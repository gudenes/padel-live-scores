import type { QualityRow } from '@/lib/scouting/data-quality'
import type { ReviewedChart } from './reviewed-batch'

const labels = new Map([
  ['winner', 'Winning pair'], ['outcome', 'Ending type'], ['final', 'Final shot'],
  ['count', 'Contact count'], ['shot', 'Shot type'], ['side', 'Forehand or backhand'],
  ['smashCount', 'Smash count'], ['servePlacement', 'Serve direction'], ['returnDirection', 'Return direction'],
])
type Value = string | number
type Difference = { point: number; stroke: number | null; field: string; first: Value; repeat: Value }
type Resolution = Difference & { result: Value; from: number; to: number; evidence: string; clipSHA256: string }
type Proof = {
  resolutions?: { version: 1; reviewed: string; source: string; entries: Resolution[] }
  rallies: { events: { differences: Difference[] } }
  openings: { cases: { point: number; checks: Record<string, { status: string; frozen: Value; video: Value }> }[] }
  expansion?: { observations: [number, number, string, Value, Value, boolean][] }
}
function check(value: unknown): asserts value {
  if (!value) throw Error('Invalid video adjudication. Check the original comparison, reviewed value and evidence.')
}
const known = (v: Value) => typeof v === 'string' ? !!v.trim() && v !== 'unknown' : Number.isSafeInteger(v) && v >= 0
const key = (n: number, field: string, stroke: number | null) => JSON.stringify([n, field, stroke])

// Call only after the office signature, archived charts and any expansion have
// been verified. Rebuild the eligible comparisons from that same signed archive.
// Indices are recorded ordinals. Display numbers can differ across a cut.
export function verifiedComparisons(chart: ReviewedChart, proof: Proof, sample: QualityRow[], expanded: boolean) {
  const block = proof.resolutions
  check(block && block.version === 1 && block.reviewed === chart.officeReview.reviewed &&
    block.source === chart.source.sha256 && Array.isArray(block.entries) && block.entries.length > 0)
  const differences = new Map<string, [Value, Value]>()
  const add = (n: number, field: string, stroke: number | null, first: Value, repeat: Value) => {
    if (!labels.has(field) || first === repeat || !known(first) || !known(repeat)) return
    const id = key(n, field, stroke)
    check(!differences.has(id))
    differences.set(id, [first, repeat])
  }
  for (const d of proof.rallies.events.differences) add(d.point, d.field, d.stroke, d.first, d.repeat)
  for (const c of proof.openings.cases) {
    for (const field of ['servePlacement', 'returnDirection']) {
      const row = c.checks[field]
      if (row?.status === 'differ') add(c.point, field, null, row.frozen, row.video)
    }
  }
  if (expanded) {
    check(proof.expansion)
    for (const [n, stroke, field, first, repeat, comparable] of proof.expansion.observations) {
      if (comparable === true) add(n, field, stroke || null, first, repeat)
    }
  }
  const verified = sample.map(row => ({ ...row }))
  for (const r of block.entries) {
    const id = key(r.point, r.field, r.stroke)
    const pair = differences.get(id)
    const row = verified.find(v => v.label === labels.get(r.field))
    const p = chart.points[r.point - 1]
    check(Number.isSafeInteger(r.point) && p && !p.unresolved && !p.ending?.unresolved &&
      pair && pair[0] === r.first && pair[1] === r.repeat && row && row.known < row.total &&
      typeof r.evidence === 'string' && r.evidence.trim() && typeof r.clipSHA256 === 'string' &&
      /^[a-f0-9]{64}$/.test(r.clipSHA256) && Number.isFinite(r.from) && Number.isFinite(r.to) &&
      r.from >= 0 && r.from < r.to && r.to <= chart.source.duration && known(r.result))
    const indexed = r.field === 'shot' || r.field === 'side'
    check(indexed ? Number.isSafeInteger(r.stroke) && r.stroke && r.stroke > 0 : r.stroke === null)
    const hits = p.contacts
    const last = hits.at(-1)
    check(last && hits.length)
    const selected = indexed ? hits[Number(r.stroke) - 1] :
      r.field === 'servePlacement' ? hits[0] : r.field === 'returnDirection' ? hits[1] : last
    check(selected && !selected.replayOnly && !selected.liveTimeMissing &&
      r.from <= selected.t && selected.t <= r.to)
    if (r.field === 'count' || r.field === 'smashCount') {
      check(!p.incomplete && !p.attemptReview && r.from <= hits[0].t &&
        hits.every(h => !h.liveTimeMissing && !h.replayOnly && !h.pending && !h.unresolved))
    } else if (r.field !== 'winner') check(!selected.pending && !selected.unresolved)
    if (r.field === 'servePlacement' || r.field === 'returnDirection') {
      check(hits[0].shot === 'serve' && !chart.officeReview.obscured.includes(r.point) &&
        (r.field !== 'returnDirection' || selected.shot === 'return'))
    }
    const values: Record<string, Value | null | undefined> = {
      winner: p.winner, outcome: p.outcome, final: last.shot, count: hits.length,
      smashCount: hits.filter(h => h.shot === 'smash').length,
      shot: selected.shot, side: selected.side, servePlacement: p.opening?.servePlacement,
      returnDirection: p.opening?.returnDirection,
    }
    check(r.result === values[r.field])
    differences.delete(id)
    row.known++
  }
  return verified
}
