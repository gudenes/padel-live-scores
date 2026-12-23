import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { videoUuid } from '@/lib/scouting/match-video'
import { validateViewerManifest } from '@/lib/lab-vision-results'
import { videoSummary } from '../../../../../../extensions/scouting-video-overlay/server-model.mjs'
import { compile } from './ultra.mjs'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export class ImportError extends Error {}
function requireField(value: unknown, message: string): asserts value {
  if (!value) throw new ImportError(message)
}
type Player = { id: string; name: string }

// The receipt checks file integrity. Authorization and all facts about this match
// come from the current admin session and database, never from the receipt.
export function readReport(id: string, input: unknown) {
  const b = input as Record<string, string>
  requireField(
    ['labvision-ultra/1.2', 'labvision-ultra/1.3'].includes(b?.format) &&
      typeof b.manifest === 'string' &&
      typeof b.chart === 'string' &&
      videoUuid.test(b.jobId),
    'Choose a LabVision Ultra 1.2 or 1.3 report package.'
  )
  requireField(sha(b.manifest) === b.digest, 'The freeze receipt has changed.')
  const sums = JSON.parse(b.manifest)?.sums
  requireField(sums?.['chart.json'] === sha(b.chart), 'The chart has changed since review.')
  const c = JSON.parse(b.chart)
  requireField(
    ['1.2', '1.3'].includes(c?.version) && b.format === 'labvision-ultra/' + c.version &&
      c.purpose === 'first-report' &&
      !c.benchmark &&
      !c.postBenchmark &&
      c.fullCoverage === true,
    'Only complete first reports can be published.'
  )
  requireField(
    c.matchId === id && videoUuid.test(c.source?.processedVideoId) && c.videoSetup?.confirmed === true,
    'Check the match and video link.'
  )
  requireField(
    Array.isArray(c.points) &&
      c.points.length > 0 &&
      c.points.length <= 500 &&
      Array.isArray(c.windows) &&
      c.windows.length <= 500 &&
      c.points.every((p: { contacts: unknown[] }) => Array.isArray(p?.contacts) && p.contacts.length <= 500),
    'Invalid match length or contacts.'
  )
  const a = compile(c)
  requireField(
    a.ready && !a.review.length,
    'Resolve all missing points, shot reviews and score differences before publishing.'
  )
  const admin = { revision: 0, writeId: c.runId, document: a.document }
  requireField(
    Buffer.byteLength(JSON.stringify(admin)) <= 1500000 &&
      sha(JSON.stringify(admin, null, 2) + '\n') === sums['admin.json'],
    'The frozen report differs from the current scoring engine.'
  )
  const summary = videoSummary(a.document)
  return {
    digest: b.digest,
    jobId: b.jobId,
    videoId: String(c.source.processedVideoId),
    matchId: id,
    runId: String(c.runId),
    players: c.players.map(({ id, name }: Player) => ({ id, name })) as Player[],
    file: c.videoSetup,
    duration: c.source.duration,
    first: c.points[0].start,
    sets: a.sets,
    document: a.document,
    score: summary.score,
    stats: summary.stats,
    points: summary.points,
    contacts: a.ledger.length,
    attempts: a.attempts.length,
  }
}
export type Report = ReturnType<typeof readReport>
export function checkTarget(report: Report, row: Record<string, any> | undefined) {
  requireField(
    row && row.status === 'finished',
    'Select a finished official match with a completed video analysis.'
  )
  requireField(!row.has_scout, 'This match already has a scouting session or draft. Nothing was changed.')
  requireField(
    same(report.players, row.players) && same(report.sets, row.sets),
    'Check the official roster, player order and set scores.'
  )
  const s = row.setup,
    m = row.manifest,
    v = report.file
  requireField(
    row.job_id === report.jobId &&
      row.file_name === v.name &&
      Number(row.byte_size) === v.size &&
      Math.abs(Number(row.duration_seconds) - report.duration) < 0.1,
    'The report must reference the full analysis displayed for this video.'
  )
  requireField(
    s?.duration === report.duration &&
      s.matchStart <= report.first &&
      s.offset === 0 &&
      s.confirmed === true &&
      s.recording === v.recording &&
      s.calibrationTime === v.t &&
      same(
        s.points?.map(({ x, y }: { x: number; y: number }) => [x, y]),
        v.points
      ) &&
      same(
        s.identities,
        v.order.map((i: number) => report.players[i].name)
      ) &&
      same(
        s.playerIds,
        report.players.map((p) => p.id)
      ) &&
      same(
        s.playerNames,
        report.players.map((p) => p.name)
      ),
    'Video timing, player links or court setup differ from this report.'
  )
  validateViewerManifest(m, s)
  requireField(
    !m.partial &&
      m.end === s.duration &&
      m.coverage?.length &&
      m.movement?.chunks === m.chunks &&
      m.movement.timebase === 'source-video-seconds' &&
      m.activity?.version === 1 &&
      m.players.every((p: { key: string }) => m.performance?.[p.key]?.observed_s > 0) &&
      s.includeBallTracking === v.includeBallTracking &&
      m.includeBallTracking === v.includeBallTracking &&
      (!v.includeBallTracking || (m.ballEngine && m.racketEngine)),
    'Check the full analysis, tracking coverage and requested ball detection.'
  )
}
