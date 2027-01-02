import { requireRevision } from './protected-revision'
import type { checkTrackingTarget } from './tracking-predecessor'
import { reviewedDelivery } from './correction-history'
import { evidence14, open14, requireField, sha } from './standard14'
export { ImportError } from './standard14'
import { isDeepStrictEqual as same } from 'node:util'
import { fourPlayerIds } from '@/lib/scouting/tracking-roster'
import type { VideoSetup } from '@/lib/scouting/video-setup'
import { videoUuid } from '@/lib/scouting/match-video'
import { validateViewerManifest } from '@/lib/lab-vision-results'
import { videoSummary } from '../../../../../../extensions/scouting-video-overlay/server-model.mjs'
import { compile } from './ultra.mjs'

type Player = { id: string; name: string }

// The receipt checks file integrity. Authorization and all facts about this match
// come from the current admin session and database, never from the receipt.
export function readReport(id: string, input: unknown) {
  const modern = (input as { format?: string })?.format === 'labvision-ultra/1.4' ? open14(input) : null
  const b = modern ?? (input as Record<string, string>)
  requireField(
    (modern || ['labvision-ultra/1.2', 'labvision-ultra/1.3'].includes(b?.format)) &&
      typeof b.manifest === 'string' &&
      typeof b.chart === 'string' &&
      videoUuid.test(b.jobId),
    'Choose a LabVision Ultra 1.2, 1.3 or 1.4 first report.'
  )
  requireField(sha(b.manifest) === b.digest, 'The freeze receipt has changed.')
  const sums = JSON.parse(b.manifest)?.sums
  requireField(sums?.['chart.json'] === sha(b.chart), 'The chart has changed since review.')
  const c = JSON.parse(b.chart)
  requireField(
    ['1.2', '1.3', '1.4'].includes(c?.version) &&
      b.format === 'labvision-ultra/' + c.version &&
      c.purpose === 'first-report' &&
      !c.benchmark &&
      reviewedDelivery(c, !!modern) &&
      (c.fullCoverage === true || (modern && c.officeReview && c.fullCoverage === false)),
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
    (a.ready && !a.review.length) || (modern && c.officeReview),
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
    evidence: modern ? evidence14(modern, a) : undefined,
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
type SavedTarget = Record<string, unknown> & { setup?: VideoSetup & { includeBallTracking?: boolean } }
type VerifiedPredecessor = ReturnType<typeof checkTrackingTarget>

// The directory can alternate between these two spellings. Pin the exact
// reviewed delivery and compare the entire ordered roster without rewriting it.
const reviewedNames = [
  {
    matchId: 'ad17b4e4-bf48-45a4-a849-623fa184bd8f',
    digest: 'c6a0666fc08da7290f4ca5b9db4988f3794e1db981b6b7bc0c3e3861060e53f8',
    slot: 3, id: '3f700d1f-eb2b-41fb-a057-dd738bcd13fe',
    full: 'Leandro Roman Augsburger', short: 'Leandro Augsburger',
  },
  {
    matchId: 'c7bdf859-55b9-4db5-8979-81477e2caba0',
    digest: 'ccaf0dfbd51b8e9d35e926f3ad8c451e4c3910bf810e0207a12070ca20930198',
    slot: 2, id: 'b7166116-0e19-410a-9fc4-59a9581a5bec',
    full: 'Jorge Nieto Ruiz', short: 'Jorge Nieto',
  },
]

export function matchesRoster(report: Report, row: SavedTarget, previous?: VerifiedPredecessor) {
  const { players, evidence } = report
  if (same(players, row.players)) return true
  if (!evidence?.delivery.local || report.file.includeBallTracking !== true ||
      !fourPlayerIds(players.map(p => p.id))) return false

  if (evidence.chart?.officeReview) {
    const rule = reviewedNames.find(r => r.matchId === report.matchId && r.digest === report.digest)
    if (!rule || players[rule.slot].id !== rule.id || players[rule.slot].name !== rule.full) return false
    return same(row.players, players.map((p, i) => i === rule.slot ? { ...p, name: rule.short } : p))
  }

  // A directory entry may omit one trailing surname. Only the server-verified
  // previous analysis can enable this exception. Both tracking setups and
  // viewers must still agree exactly with the frozen names, IDs and order.
  if (!previous || row.sole_predecessor !== true || !evidence.delivery.parent) return false

  return players.some(({ name }, slot) => {
    const parts = name.split(' ')
    if (parts.length !== 3 || !parts.every(part => /^\p{L}[\p{L}\p{M}]+$/u.test(part))) return false
    const short = parts.slice(0, 2).join(' ')
    if (players.some((p, i) => i !== slot && (p.name === short || p.name.startsWith(short + ' ')))) return false
    // Compare the entire ordered roster with just this one substitution.
    return same(row.players, players.map((p, i) => i === slot ? { ...p, name: short } : p))
  })
}

export function checkTarget(report: Report, row: SavedTarget | undefined, previous?: VerifiedPredecessor) {
  requireField(
    row && row.status === 'finished',
    'Select a finished official match with a completed video analysis.'
  )
  if (report.evidence?.delivery.protectedParent !== undefined) {
    const pin = requireRevision(report)
    requireField(row.has_scout && previous && same(pin.predecessor,previous), 'Verify the saved report first.')
  } else requireField(!row.has_scout, 'This match already has a scouting session or draft. Nothing was changed.')
  requireField(
    matchesRoster(report, row, previous) && same(report.sets, row.sets),
    'Check the official roster, player order and set scores.'
  )
  const s = row.setup,
    v = report.file
  requireField(
    row.job_id === report.jobId &&
      row.file_name === v.name &&
      Number(row.byte_size) === v.size &&
      Math.abs(Number(row.duration_seconds) - report.duration) < 0.1,
    'The report must reference the full analysis displayed for this video.'
  )
  requireField(
    s &&
      s.duration === report.duration &&
      s.matchStart <= report.first &&
      s.offset === 0 &&
      s.confirmed === true &&
      s.recording === v.recording &&
      s.calibrationTime === v.t &&
      same(
        s.points?.map((point) => (point ? [point.x, point.y] : null)),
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
  const m = validateViewerManifest(row.manifest, s)
  const supplement = report.evidence?.delivery.supplementalBall
  const requested = v.includeBallTracking
  if (supplement !== undefined) {
    requireField(
      requested === false && report.evidence?.delivery.local && same(row.verifiedBall, supplement),
      'A verified local measurement is required for supplemental ball tracking.'
    )
  }
  const measured = supplement === undefined ? requested : true
  requireField(
    !m.partial &&
      m.end === s.duration &&
      m.coverage?.length &&
      m.movement?.chunks === m.chunks &&
      m.movement.timebase === 'source-video-seconds' &&
      m.activity?.version === 1 &&
      m.players.every((p: { key: string }) => m.performance?.[p.key]?.observed_s > 0) &&
      s.includeBallTracking === measured &&
      m.includeBallTracking === measured &&
      (!measured || (m.ballEngine && m.racketEngine)),
    'Check the full analysis, tracking coverage and requested ball detection.'
  )
}
