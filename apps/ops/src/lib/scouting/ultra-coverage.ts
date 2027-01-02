import { broadcastGap, reviewedOpportunities } from '../lab-vision/ultra/reviewed-continuation.mjs'
import { intervalSeconds, recordingCoverage, shotCoverage, type ReviewWindow } from './coverage-detail'
type Hit = { replayOnly?: boolean; liveTimeMissing?: boolean; unresolved?: boolean; pending?: boolean; t: number; player: number; side?: string | null; shot: string }
type Point = {
  start: number
  end: number
  outcome: string
  winner: string
  contacts: Hit[]
  opening?: { servePlacement?: string; returnDirection?: string }
  incomplete?: boolean
  missingOpening?: string
  missingExchanges?: unknown[]
  firstFaultTimeMissing?: boolean
  hiddenFirstFault?: string
  firstFault?: number
  reason?: string
  attemptReview?: unknown
  unresolved?: boolean
  ending?: { unresolved?: boolean }
}
type Chart = { windows?: ReviewWindow[]; source: { duration: number }; fullCoverage: boolean; points: Point[] }
const time = (t: number) => Number.isFinite(t) && t >= 0

// Only a single, documented service gap qualifies. A timing placeholder is
// never a supported contact. No fields or per-rally statistics are imputed.
function serviceCredit(p: Point, obscured: boolean, number: number) {
  if (!p.incomplete || p.unresolved || p.ending?.unresolved || p.missingExchanges?.length ||
      p.attemptReview || !p.contacts.length) return
  const hits = p.contacts
  const serve = hits[0].shot === 'serve'
  const reply = hits[serve ? 1 : 0]
  if (reply?.shot !== 'return' || hits.slice(serve ? 2 : 1).some(h => ['serve','return'].includes(h.shot))) return
  // One legacy reviewed chart uses this explicit note for a first-fault boundary.
  const fault = !!p.hiddenFirstFault || p.firstFaultTimeMissing === true ||
    (p.firstFault != null && p.reason?.startsWith('First attempt obscured. Second serve visible.') === true)
  if (fault ? (!serve || obscured || !!p.missingOpening) :
      serve ? (!obscured || !!p.missingOpening) : (obscured || !p.missingOpening?.trim())) return
  const supported = obscured ? hits.slice(1) : hits
  if (supported.some(h => h.liveTimeMissing || h.replayOnly || h.pending || h.unresolved)) return
  return { number, supported: supported.length, kind: fault ? 'fault' : 'serve' }
}

// Same denominators and point eligibility as review_coverage.py · chart_counts.
// Count observed serves and returns, never a presumed pair for each point.
export function ultraCoverage(chart: Chart, held: number[], decisions?: {
  accepted: number[]
  obscuredServes: number[]
}) {
  const { points, fullCoverage: full } = chart
  const duration = chart.source.duration
  const cut = broadcastGap(chart)
  // Some reviews independently establish both opening opportunities even
  // where the live contacts are absent. Keep these in their field denominators.
  const openings = reviewedOpportunities(chart)
  const flags = new Set(held)
  if (!points.length || !time(duration) || !duration || typeof full !== 'boolean' ||
    held.some(n => !Number.isInteger(n) || n < 1 || n > points.length)) throw Error('Invalid coverage input')
  // Decisions are supplied only by the verified release of this exact chart.
  // Keep the original flags and disagreements available for the audit.
  const accepted = new Set(decisions?.accepted)
  const obscured = new Set(decisions?.obscuredServes)
  if ([...accepted].some(n => !flags.has(n)) ||
      [...obscured].some(n => !points[n - 1]?.incomplete || !points[n - 1].contacts.some(h => h.shot === 'serve')))
    throw Error('Review does not match the recorded points')
  const partialPoints: number[] = []
  const credits: { number: number; supported: number; kind: string }[] = []
  let completePoints = 0, openEndings = 0
  const rows = ['Timed outcomes', 'Timed shots with a player', 'Forehand or backhand', 'Serve direction', 'Return direction']
    .map(label => ({ label, known: 0, total: 0, missing: [] as number[] }))
  const [outcomes, shots, side, serves, returns] = rows
  function count(row: typeof rows[number], ok: boolean, n: number) {
    row.total++
    if (ok) row.known++
    else if (row.missing.at(-1) !== n) row.missing.push(n)
  }
  let previous = 0, starts = 0, ends = 0, partial = 0, disputed = 0, unflagged = 0
  for (const [i, p] of points.entries()) {
    const n = i + 1
    const start = time(p.start) && previous <= p.start && p.start <= duration
    const end = time(p.end) && p.end <= duration
    if (start) starts++
    if (end) { ends++; previous = p.end }
    const rated = ['winner', 'forced', 'unforced', 'double_fault', 'net_post'].includes(p.outcome) && ['a', 'b'].includes(p.winner)
    const timed = start && end && p.start < p.end && rated
    count(outcomes, timed, n)
    if ((cut && p.incomplete && p.contacts[0]?.shot === 'return') || openings?.serves.includes(n)) count(serves, false, n)
    if (openings?.returns.includes(n)) count(returns, false, n)
    if (p.incomplete) { partial++; partialPoints.push(n) }
    if (p.ending?.unresolved) disputed++
    let last = -1
    let complete = p.contacts.length > 0 || p.outcome === 'double_fault'
    for (const h of p.contacts) {
      const ok = time(h.t) && h.t <= duration && h.t > last &&
        (!start || h.t >= p.start) && (!end || h.t <= p.end) &&
        Number.isInteger(h.player) && h.player >= 0 && h.player < 4 &&
        typeof h.shot === 'string' && h.shot !== '' && h.shot !== 'unknown'
      if (time(h.t)) last = h.t
      count(shots, ok, n)
      if (!ok) complete = false
      count(side, h.side === 'forehand' || h.side === 'backhand', n)
      if (h.shot === 'serve') count(serves, !obscured.has(n) && ['wide', 'middle', 't', 'body'].includes(p.opening?.servePlacement ?? ''), n)
      if (h.shot === 'return') count(returns, ['parallel', 'middle', 'cross_court'].includes(p.opening?.returnDirection ?? ''), n)
    }
    const clear = !p.ending?.unresolved && !p.unresolved && !flags.has(n)
    if (p.ending?.unresolved && !accepted.has(n)) openEndings++
    if (timed && complete && p.incomplete && accepted.has(n)) {
      const row = serviceCredit(p, obscured.has(n), n)
      if (row) credits.push(row)
    }
    if (timed && complete && !p.incomplete) {
      if (clear) unflagged++
      if (clear || accepted.has(n)) completePoints++
    }
  }
  // The maximum legal loss reduces coverage without creating artificial point IDs.
  if (cut) outcomes.total += cut.maximum
  const group = outcomes.missing.length || shots.missing.length ? 3 : !full || partial ? 2 : unflagged < points.length ? 1 : 0
  const segments = chart.windows?.filter(w => points.some(p => p.start >= w.start && p.start < w.end)).length
  const recording = recordingCoverage(chart.windows, duration, full)
  const classifications = shotCoverage(points.map((p, index) => ({ number: index + 1, contacts: p.contacts })))
  // A known interruption in a rally is measurable. A missing stretch of
  // the match with no point evidence must not earn a near-perfect score.
  const interrupted = chart.windows?.filter(w => w.gap) ?? []
  const checked = chart.windows?.filter(w => w.checked && time(w.start) && w.end <= duration + 0.001) ?? []
  const gapsLocated = partial > 0 && intervalSeconds(checked) >= duration - 0.001 &&
    interrupted.every(w => (cut && w.start <= cut.time && cut.time < w.end) || partialPoints.some(n => points[n - 1].start < w.end && points[n - 1].end > w.start)) &&
    partialPoints.every(n => interrupted.some(w => points[n - 1].start < w.end && points[n - 1].end > w.start))
  const review = {
    ...(cut ? { scoreGap: { after: cut.after, maximum: cut.maximum } } : {}),
    ...(credits.length && gapsLocated ? { credits } : {}),
    gapsLocated,
    accepted: accepted.size, completePoints, openEndings, partialPoints,
    obscuredServes: [...obscured],
  }
  return {
    recording, classifications, rows, segments, starts, ends, full, partial, disputed,
    unflagged, total: points.length, flags: flags.size, group,
    ...(partial || accepted.size ? { review } : {}),
  }
}
export type UltraCoverage = ReturnType<typeof ultraCoverage>
