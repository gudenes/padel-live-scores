import { preserveParent, recoverOriginal, replaceParent, requireRevision, savedParent } from '@/lib/lab-vision/ultra/protected-revision'
import { after } from 'next/server'
import { localReportDir, publishMovement } from '@/lib/lab-vision/movement-publication'
import { archive14, requireField, sha } from '@/lib/lab-vision/ultra/standard14'
import { linkMeasurements, mapMeasurements, verifyRecording } from '@/lib/lab-vision/ultra/local-tracking'
import { checkTrackingTarget } from '@/lib/lab-vision/ultra/tracking-predecessor'
import { importResearch, ResearchError, saveDecision } from '@/lib/lab-vision/ultra/research'
import { invalidateIntelligence } from '@/lib/scouting/intelligence/cache'
import { isDeepStrictEqual as same } from 'node:util'
import { importComparison, ComparisonError } from '@/lib/lab-vision/ultra/comparison'
import { auth } from '@/lib/auth'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
import { pgPool } from '@/lib/db'
import { check } from '@/lib/rate-limit'
import { videoUuid } from '@/lib/scouting/match-video'
import { jobBody, jobJson as json } from '@/lib/lab-vision-jobs'
import { checkTarget, ImportError, readReport } from '@/lib/lab-vision/ultra/report'

export const runtime = 'nodejs'

// Match the viewer's ordering so a newer sample cannot displace a full run.
const target = `SELECT m.status, v.object_key, v.broadcast_offset, v.calibration_setup,
 (j.owner_user_id=v.owner_user_id AND j.result->'imported' IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.lab_vision_jobs
    WHERE video_id=v.id AND id<>j.id AND status IN ('queued','running','complete'))) AS native_owner,
 EXISTS (SELECT 1 FROM public.lab_vision_jobs WHERE video_id=v.id AND status IN ('queued','running','complete')) AS busy,
 (j.owner_user_id=v.owner_user_id AND j.result->'imported' IS NULL
  AND (j.setup - 'analysisSeconds' - 'includeBallTracking')=v.calibration_setup
  AND NOT EXISTS (SELECT 1 FROM public.lab_vision_jobs
    WHERE video_id=v.id AND id<>j.id AND status IN ('queued','running','complete'))
  AND NOT EXISTS (SELECT 1 FROM public.operator_video_scouting_ultra_sources WHERE match_id=m.id)
 ) AS sole_predecessor,
 v.file_name, v.byte_size, v.duration_seconds,
 (SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) ORDER BY slot.n)
  FROM unnest(array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id])
  WITH ORDINALITY slot(id,n) JOIN public.players p ON p.id=slot.id) AS players,
 (SELECT jsonb_agg(jsonb_build_object('a',s.pair1_games,'b',s.pair2_games) ORDER BY s.set_number)
  FROM public.sets s WHERE s.match_id=m.id) AS sets,
 (EXISTS (SELECT 1 FROM public.operator_scouting_sessions WHERE match_id=m.id) OR
  EXISTS (SELECT 1 FROM public.operator_video_scouting_sessions WHERE match_id=m.id)) AS has_scout,
 j.id AS job_id,j.setup,j.result->'viewer'->'manifest' AS manifest
 FROM public.matches m JOIN public.match_video_uploads v ON v.match_id=m.id
 LEFT JOIN LATERAL (SELECT id,owner_user_id,setup,result FROM public.lab_vision_jobs
   WHERE video_id=v.id AND status='complete' AND result->'viewer' IS NOT NULL
   ORDER BY (setup->>'analysisSeconds')::numeric DESC,updated_at DESC LIMIT 1) j ON true
 WHERE m.id=$1 AND v.id=$2 AND v.match_kind='canonical' AND v.status='ready' AND v.owner_user_id=$3`

// Insert only. No upsert, assignment change, replacement or revision increment.
const insert = `INSERT INTO public.operator_video_scouting_sessions
 (match_id,revision,write_id,document,score,stats,players,updated_by,updated_at,
  updated_by_user_id,assigned_scouter_user_id,creator_user_id)
 SELECT $1,1,$2,$3,$4,$5,$6,$7,now(),$8,$8,$8
 WHERE NOT EXISTS (SELECT 1 FROM public.operator_scouting_sessions WHERE match_id=$1)
 ON CONFLICT (match_id) DO NOTHING RETURNING revision`

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = (await auth())?.user
  if (!user?.id || !user.isOperator) return json({ error: 'Administrator access required.' }, 403)
  if (!hasAdminRequestOrigin(req)) return json({ error: 'Invalid origin.' }, 403)
  if (!check('ultra:' + user.id, 12, 60000).allowed)
    return json({ error: 'Wait a minute before trying again.' }, 429)
  const { id } = await params,
    action = new URL(req.url).searchParams.get('action')
  if (videoUuid.test(id) && (action === 'preview-comparison' || action === 'publish-comparison')) {
    try {
      const body = await jobBody(req, 2500000)
      if (typeof body?.snapshot !== 'string') return json({ error: 'Choose a comparison file.' }, 400)
      return json(
        await importComparison(
          id,
          body.snapshot,
          action === 'publish-comparison',
          req.headers.get('x-ultra-digest')
        )
      )
    } catch (e) {
      if (e instanceof ComparisonError) return json({ error: e.message }, 409)
      if (e instanceof SyntaxError) return json({ error: 'Invalid comparison file.' }, 400)
      return json({ error: 'Could not verify the comparison. Refresh the report before retrying.' }, 503)
    }
  }
  if (videoUuid.test(id) && action === 'review-point') {
    try {
      const body = await jobBody(req, 5000)
      return json(await saveDecision(id, body, user.id))
    } catch (e) {
      if (e instanceof ResearchError) return json({ error: e.message }, 409)
      return json({ error: 'Save unconfirmed. Refresh the review before trying again.' }, 503)
    }
  }
  if (action === 'download-original' && videoUuid.test(id)) {
    try {
      const row = (await pgPool().query(
        'SELECT archive_gzip,archive_sha256 FROM public.operator_video_scouting_ultra_sources WHERE match_id=$1 AND imported_by=$2',
        [id,user.id]
      )).rows[0]
      if (!row) return json({error: 'No protected original available.'},404)
      const snapshot = recoverOriginal(id,Buffer.from(row.archive_gzip),row.archive_sha256)
      return new Response(snapshot,{headers:{
        'Cache-Control':'private, no-store', 'Content-Type':'application/json',
        'Content-Disposition':'attachment; filename="original-'+id+'.json"',
        'X-Content-Type-Options':'nosniff', 'X-Original-SHA256':sha(snapshot),
      }})
    } catch { return json({error:'Original unavailable or verification failed.'},409) }
  }
  const revision = action === 'preview-revision' || action === 'publish-revision'
  if (!videoUuid.test(id) || !['preview', 'publish', 'preview-revision', 'publish-revision'].includes(action ?? ''))
    return json({ error: 'Choose a match and an action.' }, 400)
  const write = action === 'publish' || action === 'publish-revision'
  let r: ReturnType<typeof readReport>
  try {
    const payload = await jobBody(req, 6000000)
    if (!revision && payload?.format === 'labvision-ultra/research-1.4') {
      try {
        return json(
          await importResearch(id, JSON.stringify(payload), write, req.headers.get('x-ultra-digest'))
        )
      } catch (e) {
        if (e instanceof ResearchError) return json({ error: e.message }, 409)
        return json({ error: 'Unable to verify this release. Check the Ultra library before retrying.' }, 503)
      }
    }
    r = readReport(id, payload)
    requireField(revision === (r.evidence?.delivery.protectedParent !== undefined), 'Choose the correct import action.')
    if (revision) requireRevision(r)
    if (write && req.headers.get('x-ultra-digest') !== r.digest)
      throw new ImportError('Preview this file before publishing.')
  } catch (e) {
    return json(
      {
        error:
          e instanceof ImportError
            ? e.message
            : 'Invalid package. Verify the frozen chart and scoring rules.',
      },
      400
    )
  }
  let db
  try {
    db = await pgPool().connect()
    const parent = revision ? requireRevision(r) : undefined
    const expectedRevision = parent ? parent.revision + 1 : 1
    let snapshot: string | undefined
    let archive: Buffer | undefined
    let measured: Awaited<ReturnType<typeof verifyRecording>>
    let verifiedKey: string | undefined
    let shotMap: Awaited<ReturnType<typeof mapMeasurements>> | undefined
    if (r.evidence) {
      const current = (await db.query(target, [id, r.videoId, user.id])).rows[0]
      requireField(
        current?.status === 'finished' && (revision ? current.has_scout : !current.has_scout),
        'Check the upload and existing scouts. No session was replaced.'
      )
      if (revision) snapshot = await savedParent(db, r, user.id, false)
      verifiedKey = current.object_key
      measured = await verifyRecording(r, current)
      checkTarget(r, { ...current, ...measured }, measured?.predecessor)
      archive = await archive14(id, r.evidence, measured?.receipt)
      if (revision) {
        requireField(snapshot && measured?.predecessor, 'Verify the previous report and tracking.')
        archive = preserveParent(id, archive, snapshot)
      }
      if (write && measured) shotMap = await mapMeasurements(r, measured)
    }
    await db.query(write ? 'BEGIN' : 'BEGIN READ ONLY')
    if (write) await db.query('SELECT id FROM public.matches WHERE id=$1 FOR UPDATE NOWAIT', [id])
    if (write && r.evidence)
      await db.query('SELECT id FROM public.match_video_uploads WHERE id=$1 FOR UPDATE NOWAIT', [r.videoId])
    // The upload lock serializes new FK inserts. Lock existing jobs too, including
    // inactive ones, so no status or calibration can change during the recheck.
    if (write && measured?.predecessor)
      await db.query('SELECT id FROM public.lab_vision_jobs WHERE video_id=$1 FOR UPDATE NOWAIT', [r.videoId])
    if (revision) {
      requireField(await savedParent(db, r, user.id, write) === snapshot, 'A different scout is now active.')
    }
    const row = (await db.query(target, [id, r.videoId, user.id])).rows[0]
    if (r.evidence) {
      requireField(row && row.object_key === verifiedKey, 'The upload changed. Refresh first.')
      checkTrackingTarget(r, row, measured?.predecessor)
    }
    checkTarget(r, measured ? { ...row, ...measured } : row, measured?.predecessor)
    if (write) {
      const saved = revision
        ? await replaceParent(db, r, user.id, user.email ?? 'operator', snapshot!)
        : await db.query(insert, [
        id,
        r.runId,
        JSON.stringify(r.document),
        JSON.stringify(r.score),
        JSON.stringify(r.stats),
        JSON.stringify(r.players),
        user.email ?? 'operator',
        user.id,
      ])
      if (saved.rows[0]?.revision !== expectedRevision)
        throw new ImportError('Another scout was saved. No report was replaced.')
      const copy = (
        await db.query(
          'SELECT revision,write_id,document,players,score,stats FROM public.operator_video_scouting_sessions WHERE match_id=$1',
          [id]
        )
      ).rows[0]
      if (
        copy?.revision !== expectedRevision ||
        copy.write_id !== r.runId ||
        !same(copy.players, r.players) ||
        !same(copy.document, JSON.parse(JSON.stringify(r.document)))
      )
        throw new ImportError('Verification failed. The import was rolled back.')
      if (r.evidence && archive) {
        requireField(
          same(copy.stats, JSON.parse(JSON.stringify(r.stats))) &&
            same(copy.score, JSON.parse(JSON.stringify(r.score))),
          'The saved score or player statistics changed.'
        )
        if (measured) await linkMeasurements(db, r, measured, user.id, shotMap)
        const sum = sha(archive)
        const evidence = await db.query(
          `INSERT INTO public.operator_video_scouting_ultra_sources
             (match_id,run_id,video_id,job_id,source_sha256,freeze_sha256,parent_sha256,archive_sha256,archive_gzip,imported_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT DO NOTHING RETURNING archive_gzip,freeze_sha256,archive_sha256`,
          [
            id,
            r.runId,
            r.videoId,
            r.jobId,
            r.evidence.source,
            r.digest,
            r.evidence.delivery.parent?.freeze ?? null,
            sum,
            archive,
            user.id,
          ]
        )
        const stored = evidence.rows[0]
        if (revision && stored)
          requireField(recoverOriginal(id,Buffer.from(stored.archive_gzip),sum) === snapshot,
            'Original readback failed. Nothing was changed.')
        requireField(
          stored?.freeze_sha256 === r.digest &&
            stored.archive_sha256 === sum &&
            Buffer.from(stored.archive_gzip).equals(archive),
          'Source verification failed. The import was rolled back.'
        )
      }
    }
    await db.query('COMMIT')
    if (write) invalidateIntelligence()
    if (write && r.evidence) {
      const job = r.jobId
      after(async () => {
        try {
          await publishMovement(
            job,
            process.env.NODE_ENV === 'development' ? { directory: localReportDir() } : {}
          )
        } catch {
          console.warn('Movement publication deferred for analysis', job)
        }
      })
    }
    return json({
      saved: write,
      ...(parent ? { originalRevision: parent.revision, originalSHA256: parent.sessionSHA256, revision: expectedRevision } : {}),
      ...(r.evidence
        ? { version: '1.4', linkedMeasurements: !!measured, preserved: !!archive && write }
        : {}),
      matchId: id,
      jobId: r.jobId,
      digest: r.digest,
      names: r.players.map((p) => p.name),
      sets: r.sets,
      points: r.points,
      contacts: r.contacts,
      attempts: r.attempts,
      file: r.file.name,
    })
  } catch (e) {
    await db?.query('ROLLBACK').catch(() => {})
    if (e instanceof ImportError) return json({ error: e.message }, 409)
    return json(
      {
        error: write
          ? 'Save unconfirmed. Refresh the server copy before retrying.'
          : 'Could not check the match and analysis. Verify the recording and try again.',
      },
      503
    )
  } finally {
    db?.release()
  }
}
