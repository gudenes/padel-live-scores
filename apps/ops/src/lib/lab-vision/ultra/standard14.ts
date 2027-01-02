import { reviewedBatch } from './reviewed-batch'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'
import { videoUuid } from '@/lib/scouting/match-video'
import { sealedQuality, type SealedChecks } from '@/lib/scouting/sealed-quality'
import { compile } from './ultra.mjs'
import { loadResearch, replayResearch, ResearchError } from './research'
import type { SupplementalBall } from './supplemental-ball'
import { verifiedHistory } from './correction-history'

export class ImportError extends Error {}
export function requireField(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ImportError(message)
}
export const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
export const pretty = (x: unknown) => JSON.stringify(x, null, 2) + '\n'
const hex = /^[a-f0-9]{64}$/
type Files = { 'chart.json': string; 'analysis.json': string; 'admin.json': string }
type Bundle = {
  format: 'labvision-ultra/1.4'
  manifest: string
  digest: string
  jobId: string
  files: Files
}
type Delivery = {
  protectedParent?: unknown
  jobId: string
  mediaETag: string
  supplementalBall?: SupplementalBall
  independent?: SealedChecks
  parent?: { digest: string; freeze: string }
  local?: { attemptId: string; receipt: string }
}

// Keep the original three-file freeze. Compression is for transport only.
export function open14(packet: unknown) {
  const b = packet as Bundle
  requireField(
    b?.format === 'labvision-ultra/1.4' &&
      typeof b.manifest === 'string' &&
      b.manifest.length < 4096 &&
      sha(b.manifest) === b.digest &&
      videoUuid.test(b.jobId) &&
      same(Object.keys(b.files).sort(), ['admin.json', 'analysis.json', 'chart.json']),
    'Check the 1.4 package and freeze receipt.'
  )
  const sums = JSON.parse(b.manifest)?.sums
  requireField(same(Object.keys(sums).sort(), Object.keys(b.files).sort()), 'Incomplete 1.4 freeze.')
  function read(name: keyof Files, limit: number) {
    const encoded = b.files[name]
    requireField(typeof encoded === 'string', 'Missing compressed file.')
    const zipped = Buffer.from(encoded, 'base64')
    requireField(zipped.toString('base64') === encoded, 'Invalid compressed file.')
    const bytes = gunzipSync(zipped, { maxOutputLength: limit })
    requireField(sha(bytes) === sums[name], 'A file differs from its 1.4 freeze.')
    return bytes.toString('utf8')
  }
  const chart = read('chart.json', 12000000)
  read('analysis.json', 24000000)
  read('admin.json', 6000000)
  return { ...b, chart }
}

export function evidence14(b: ReturnType<typeof open14>, analysis: ReturnType<typeof compile>) {
  const chart = JSON.parse(b.chart)
  if (chart.officeReview) {
    try { reviewedBatch(chart, analysis) }
    catch { throw new ImportError('Verify the office approval, reviewed evidence and a data quality score above 90.') }
  }
  const d: Delivery = chart.delivery
  requireField(
    chart.version === '1.4' &&
      d?.jobId === b.jobId &&
      typeof d.mediaETag === 'string' &&
      /^"[a-f0-9]{32}(?:-[1-9]\d*)?"$/i.test(d.mediaETag) &&
      (!d.parent || (hex.test(d.parent.freeze) && hex.test(d.parent.digest))) &&
      (!d.local || (videoUuid.test(d.local.attemptId) && hex.test(d.local.receipt))) &&
      (d.supplementalBall === undefined || (d.local && chart.videoSetup?.includeBallTracking === false)) &&
      chart.videoSetup?.upload === 'existing' &&
      chart.source?.processedVideoId &&
      hex.test(chart.source.sha256) &&
      Number.isSafeInteger(chart.videoSetup.size) &&
      chart.videoSetup.size > 0 &&
      analysis.score.phase === 'finished' &&
      same(analysis.sets, chart.observedSets) &&
      chart.points.every(
        (p: {
          incomplete?: boolean
          unresolved?: boolean
          contacts: { pending?: boolean; unresolved?: boolean }[]
        }) => (!p.incomplete || !!chart.officeReview) && !p.unresolved && p.contacts.every((h) => !h.pending && !h.unresolved)
      ),
    'A 1.4 first report requires a verified upload, complete coverage and cleared calls.'
  )
  requireField(
    sha(pretty(analysis)) === JSON.parse(b.manifest).sums['analysis.json'],
    'Full 1.4 analysis differs from the frozen measurements.'
  )
  if (d.independent !== undefined) {
    try {
      sealedQuality(chart, compile)
    } catch {
      throw new ImportError('The independent checks do not match the original Ultra freeze or its sample.')
    }
  }
  return {
    packet: { format: b.format, jobId: b.jobId, manifest: b.manifest, digest: b.digest, files: b.files },
    chart,
    delivery: d,
    source: String(chart.source.sha256),
  }
}
export type Evidence14 = ReturnType<typeof evidence14>

// Only delivery metadata can differ from a previously reviewed, clean study.
// A study file itself can never be submitted as a first report.
export async function archive14(
  id: string,
  evidence: Evidence14,
  verifiedRecording?: { bytes: number; sourceSHA256: string }
) {
  const { packet, chart, delivery } = evidence
  const prior = await loadResearch(id)
  requireField(!!prior === !!delivery.parent, 'Check the current Ultra research version before publishing.')
  let original
  if (chart.officeReview) {
    reviewedBatch(chart, undefined, true)
    requireField(verifiedRecording?.sourceSHA256 === chart.source.sha256 &&
      verifiedRecording?.bytes === chart.videoSetup.size, 'The local recording does not match the reviewed video.')
  }
  if (prior && chart.officeReview) {
    const raw = JSON.stringify(prior.b)
    const active = replayResearch(id, raw)
    requireField(active.summary.digest === prior.s.digest && active.summary.digest === delivery.parent?.digest &&
      active.summary.freeze === delivery.parent.freeze && active.c.source.sha256 === chart.source.sha256 &&
      same(active.c.players, chart.players), 'The reviewed parent changed.')
    requireField(!('revision' in active.c) && !('revision' in active.b) &&
      !('postBenchmark' in active.c) && !('parentRunId' in active.c) && !('delivery' in active.c) &&
      active.c.runId !== chart.runId, 'Expected the reviewed original version.')
    const originalReplay = compile(active.c)
    const analysis = pretty(originalReplay)
    const admin = pretty({ revision: 0, writeId: active.c.runId, document: originalReplay.document })
    const sums = JSON.parse(active.b.manifest).sums
    requireField(sha(analysis) === sums['analysis.json'] && sha(admin) === sums['admin.json'],
      'Unable to verify the original review.')
    original = { research: raw, analysis, admin }
  } else if (prior) {
    const raw = JSON.stringify(prior.b)
    const active = replayResearch(id, raw)
    const { c, b, summary } = active
    requireField(
      !prior.s.provisional &&
        !summary.provisional &&
        !prior.s.held.length &&
        !summary.held.length &&
        prior.s.digest === summary.digest &&
        summary.digest === delivery.parent?.digest &&
        summary.freeze === delivery.parent.freeze &&
        c.runId !== chart.runId &&
        c.fullCoverage &&
        !('delivery' in c),
      'The original research version changed or still has open calls.'
    )
    const old = c as typeof c & { videoSetup: { size?: number; includeBallTracking: boolean } }
    // Older charts sometimes omitted size. Only a trusted local tracking receipt
    // checked against the hosted recording can supply it. Keep the parent intact.
    const setup = old.videoSetup
    requireField(
      setup &&
        (Object.hasOwn(setup, 'size')
          ? setup.size === chart.videoSetup.size
          : delivery.local &&
            verifiedRecording?.sourceSHA256 === old.source.sha256 &&
            verifiedRecording.bytes === chart.videoSetup.size),
      'The original recording size is different or could not be verified.'
    )
    const expected = {
      ...old,
      purpose: 'first-report',
      runId: chart.runId,
      delivery,
      source: { ...old.source, processedVideoId: chart.source.processedVideoId },
      videoSetup: chart.videoSetup,
    }
    requireField(
      same(chart, expected) &&
        old.videoSetup.includeBallTracking === chart.videoSetup.includeBallTracking,
      'The linked report changed a scoring call or an original measurement.'
    )
    // Restore the exact parent admin and analysis bytes, including fields the viewer omits.
    const a = compile(c)
    const analysis = pretty(a)
    const admin = pretty({ revision: 0, writeId: c.runId, document: a.document })
    const sums = JSON.parse(b.manifest).sums
    requireField(
      a.ready &&
        !a.review.length &&
        sha(analysis) === sums['analysis.json'] &&
        sha(admin) === sums['admin.json'],
      'Unable to verify the complete original freeze.'
    )
    try {
      const history = await verifiedHistory(active)
      original = { research: raw, analysis, admin, ...(history.length && { history }) }
    } catch (error) {
      if (error instanceof ResearchError) throw new ImportError(error.message)
      throw error
    }
  }
  const archive = gzipSync(JSON.stringify({ version: 1, packet, original }), { level: 4 })
  requireField(archive.length <= 16_000_000, 'The full Ultra history exceeds the report archive limit.')
  return archive
}
