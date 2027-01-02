import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { isDeepStrictEqual as same } from 'node:util'
import type { PoolClient } from 'pg'
import { videoStorage } from '@/lib/match-video-storage'
import { validateJobSetup } from '@/lib/lab-vision-jobs'
import { validateViewerManifest, viewerAssets } from '@/lib/lab-vision-results'
import { prepareReview } from '@/lib/lab-vision/prepare-review'
import { resolveShotMapInput, shotMapInput, trackingChunkReader } from '@/lib/lab-vision/prepare-shot-map'
import {
  buildShotMap,
  currentPublishedShotMap,
  type ShotMapPublication,
} from '@/lib/lab-vision/shot-map-publication'
import { requireField, sha } from './standard14'
import { verifySupplementalBall } from './supplemental-ball'
import { checkTrackingTarget, type TrackingTarget } from './tracking-predecessor'
import type { Report } from './report'

const hex = /^[a-f0-9]{64}$/

// Trusted preparation writes the receipt last, after comparing the stored bytes.
// Never accept storage paths, worker credentials or tracking data from the browser.
export async function verifyRecording(report: Report, row: TrackingTarget) {
  const b = report.evidence
  if (!b) return
  const { client, Bucket } = videoStorage()
  const file = await client.send(new HeadObjectCommand({ Bucket, Key: row.object_key }))
  requireField(
    file.ContentLength === report.file.size && file.ETag === b.delivery.mediaETag,
    'The uploaded file changed.'
  )
  const local = b.delivery.local
  if (!local || (!row.sole_predecessor && !b.delivery.protectedParent)) checkTrackingTarget(report, row)
  if (!local) return
  const base = `analysis/${report.jobId}/${local.attemptId}/`
  async function get(name: string, limit: number) {
    const obj = await client.send(new GetObjectCommand({ Bucket, Key: base + name }))
    requireField(
      obj.ContentLength && obj.ContentLength <= limit && obj.Body,
      'Missing or oversized tracking record.'
    )
    const bytes = Buffer.from(await obj.Body.transformToByteArray())
    requireField(obj.ContentLength === bytes.length, 'Incomplete tracking record.')
    return bytes
  }
  const bytes = await get('import.json', 1000000)
  requireField(sha(bytes) === local.receipt, 'The tracking receipt changed.')
  const r = JSON.parse(bytes.toString('utf8'))
  requireField(
    r.version === 1 &&
      r.origin === 'mac-fast-lite-v1' &&
      r.matchId === report.matchId &&
      r.jobId === report.jobId &&
      r.attemptId === local.attemptId &&
      r.videoId === report.videoId &&
      r.etag === file.ETag &&
      r.bytes === file.ContentLength &&
      r.sourceSHA256 === b.source &&
      hex.test(r.trackSHA256) &&
      hex.test(r.calibrationSHA256) &&
      hex.test(r.archive?.sha256) &&
      Number.isSafeInteger(r.archive.size) &&
      r.archive.size > 0 &&
      r.archive.size <= 5 * 1024 ** 3 &&
      r.metrics &&
      typeof r.metrics === 'object' &&
      !Array.isArray(r.metrics) &&
      JSON.stringify(r.metrics).length <= 50000,
    'The measured results belong to a different match, video or analysis.'
  )
  const predecessor = checkTrackingTarget(report, row, r.predecessor)
  const setup = validateJobSetup(r.setup, {
    ...row,
    byte_size: Number(row.byte_size),
    roster_ids: report.players.map((p) => p.id),
  })
  requireField(
    setup.matchStart === 0 &&
      r.setup.analysisSeconds === report.duration &&
      !setup.scoutingAnchor &&
      same(setup.identities, r.setup.identities),
    'Check the tracking clock and the four names.'
  )
  const assets = viewerAssets(r.viewer, report.duration)
  const manifestBytes = await get('viewer/manifest.json', 2 * 1024 * 1024)
  const manifest = validateViewerManifest(JSON.parse(manifestBytes.toString('utf8')), r.setup)
  requireField(
    r.viewer.assets.find((a: { file: string }) => a.file === 'manifest.json')?.sha256 ===
      sha(manifestBytes) &&
      assets.length === manifest.chunks * 2 + 1 &&
      manifest.movement?.chunks === manifest.chunks &&
      manifest.players.every(
        (p: { name: string; id: string }) =>
          r.metrics[p.name] && report.players.some((x) => x.id === p.id && x.name === p.name)
      ),
    'Incomplete playback or movement assets.'
  )
  const expected = new Map(assets.map((a) => [base + 'viewer/' + a.file, a.size]))
  expected.set(base + 'results.tar.gz', r.archive.size)
  if (predecessor) {
    // The upload retains its broadcast clock. All new playback uses file seconds,
    // including readers that would otherwise fall back to the upload offset.
    requireField(
      same(manifest.scoutingAlignment, { version: 1, offsetSeconds: 0, method: predecessor.clock }),
      'The new tracking must use the source video clock.'
    )
    expected.set(base + 'import.json', bytes.length)
  }
  // Prefix isolation plus exact inventory prevents using another job or partial upload.
  let continuation: string | undefined
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket, Prefix: base, ContinuationToken: continuation })
    )
    for (const entry of page.Contents ?? []) {
      if (predecessor)
        requireField(entry.Key && expected.has(entry.Key), 'Unexpected or duplicate analysis file.')
      if (entry.Key && expected.has(entry.Key)) {
        requireField(expected.get(entry.Key) === entry.Size, 'An analysis file has the wrong size.')
        expected.delete(entry.Key)
      }
    }
    continuation = page.NextContinuationToken
  } while (continuation)
  requireField(expected.size === 0, 'Upload all measured results before importing the report.')
  const verifiedBall = b.delivery.supplementalBall === undefined
    ? undefined
    : await verifySupplementalBall(
        b.delivery.supplementalBall, report.file.includeBallTracking, r, manifestBytes, get
      )
  return { job_id: report.jobId, setup: r.setup, manifest, receipt: r, base, verifiedBall, predecessor }
}

type Local = NonNullable<Awaited<ReturnType<typeof verifyRecording>>>
// Read the existing measurements before taking locks. There is no video decode or worker call.
export async function mapMeasurements(report: Report, local: Local): Promise<ShotMapPublication> {
  const viewer = { prefix: local.base + 'viewer/', manifest: local.manifest }
  const job = { id: report.jobId, video_id: report.videoId, setup: local.setup, result: { viewer } }
  const source = { matchId: report.matchId, players: report.players, originalDocument: report.document }
  const input = resolveShotMapInput(job, report.matchId, source, [], null)
  requireField(input, 'The recording and the scout could not be aligned.')
  const signal = AbortSignal.timeout(45000)
  const built = await buildShotMap(input, trackingChunkReader(input.prefix, signal), signal)
  requireField(built.complete, 'Tracking data was unavailable for one or more shots. Retry the import.')
  return { status: 'ready', data: built.data }
}

export async function linkMeasurements(
  db: PoolClient,
  report: Report,
  local: Local,
  operator: string,
  shotMap: ShotMapPublication | undefined
) {
  const { base, receipt, manifest, setup } = local
  const job = { id: report.jobId, video_id: report.videoId, setup }
  // Use the uncommitted native scout in the same transaction, as the normal viewer will.
  const viewer = { prefix: base + 'viewer/', manifest }
  const review = await prepareReview(job, manifest, db)
  requireField(
    review.status === 'ready' && review.points === report.points,
    'The shot workspace could not resolve the saved scout.'
  )
  const current = await shotMapInput({ ...job, result: { viewer } }, report.matchId, 'canonical', db)
  requireField(
    current && currentPublishedShotMap(shotMap, current),
    'The saved scout and the prepared shot map differ.'
  )
  const result = {
    archiveKey: base + 'results.tar.gz',
    metrics: receipt.metrics,
    pipeline: 'lab-vision-mac-v1',
    requiresReview: true,
    review,
    shotMap,
    viewer,
    imported: {
      method: receipt.origin,
      receipt: report.evidence!.delivery.local!.receipt,
      source: receipt.sourceSHA256,
      track: receipt.trackSHA256,
      calibration: receipt.calibrationSHA256,
      archive: receipt.archive.sha256,
      ...(local.predecessor && { predecessor: local.predecessor }),
    },
  }
  // An import has no worker, lease or queued stage. Keep all earlier jobs intact.
  const inserted = await db.query(
    `INSERT INTO public.lab_vision_jobs
       (id,video_id,owner_user_id,setup,status,stage,attempt_id,result)
     SELECT $1,$2,$3,$4,'complete','review',$5,$6
     WHERE NOT EXISTS (SELECT 1 FROM public.lab_vision_jobs
       WHERE video_id=$2 AND status IN ('queued','running','complete') AND id IS DISTINCT FROM $7::uuid)
       AND ($7::uuid IS NULL OR EXISTS (SELECT 1 FROM public.lab_vision_jobs
         WHERE id=$7 AND video_id=$2 AND owner_user_id=$3 AND status='complete'))
     ON CONFLICT DO NOTHING RETURNING id, video_id, setup, result`,
    [
      job.id,
      job.video_id,
      operator,
      JSON.stringify(setup),
      receipt.attemptId,
      JSON.stringify(result),
      local.predecessor?.jobId ?? null,
    ]
  )
  const saved = inserted.rows[0]
  requireField(
    saved?.id === job.id &&
      saved.video_id === job.video_id &&
      same(saved.setup, setup) &&
      same(saved.result, JSON.parse(JSON.stringify(result))),
    'The tracking link could not be verified. No report was saved.'
  )
}
