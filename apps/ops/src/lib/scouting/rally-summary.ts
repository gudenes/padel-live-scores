import { guideFacts } from './intelligence/guide-facts'
import { rallyLength } from './intelligence/rally-length'
import { guideValue } from './intelligence/guide-metrics'
import { shots, type Shot } from './shots'

// Keep the bucket boundaries exact when subtracting two video timestamps.
export const gapBounds = [0.5, 0.75, 1, 1.25, 1.5, 1.75] as const
function gapSample() {
  const values: number[] = []
  const bins = Array.from({ length: gapBounds.length + 1 }, () => 0)
  const lengths = Array.from({ length: 5 }, () => ({ sum: 0, count: 0 }))
  let seconds = 0
  let rallies = 0
  return {
    add(gap: number, band: number, first: boolean) {
      if (first) rallies++
      values.push(gap)
      seconds += gap
      const bin = gapBounds.findIndex((upper) => gap < upper)
      bins[bin < 0 ? gapBounds.length : bin]++
      lengths[band].sum += gap
      lengths[band].count++
    },
    summary() {
      values.sort((a, b) => a - b)
      const count = values.length
      return {
        count,
        rallies,
        bins,
        mean: count ? seconds / count : null,
        median: count ? (values[Math.floor((count - 1) / 2)] + values[Math.floor(count / 2)]) / 2 : null,
        lengths: lengths.map(({ sum, count }) => ({ count, mean: count ? sum / count : null })),
      }
    },
  }
}

// Reuse the player guide's validated contacts, serve handling and video clock.
// Shared counters in the four player rows describe the same rallies.
type Inputs = Parameters<typeof guideFacts>
export function rallySummary(points: Inputs[0], log: Inputs[1], rallies: Inputs[2], unknown: Inputs[3]) {
  const matchGaps = gapSample()
  const playerGaps = Array.from({ length: 4 }, gapSample)
  const completePoints: { id: string; sequenceAssistBy: number | null }[] = []
  const facts = guideFacts(points, log, rallies, unknown, false, (hits, band, point, assistant) => {
    completePoints.push({ id: point.id, sequenceAssistBy: point.outcome === 'winner' ? assistant : null })
    // A gap belongs to the player making the next contact. The serve only starts the clock.
    const seen = new Set<number>()
    for (let i = 1; i < hits.length; i++) {
      const gap = Math.round((hits[i].t! - hits[i - 1].t!) * 1e6) / 1e6
      const receiver = hits[i].player
      matchGaps.add(gap, band, i === 1)
      playerGaps[receiver].add(gap, band, !seen.has(receiver))
      seen.add(receiver)
    }
  })
  const [all] = facts
  if (!all.complete) return null
  const types = (Object.keys(shots) as Shot[])
    .map((key) => {
      const counts = facts.map((f) => f['shot_' + key] ?? 0)
      return { key, counts, total: counts.reduce((sum, n) => sum + n, 0) }
    })
    .filter((row) => row.total > 0)
  // One representative per pair. These are point wins, including opponents’ errors.
  const sides = [facts[0], facts[2]].map((f) => rallyLength(f)!)
  const gaps = playerGaps.map((sample) => sample.summary())
  const pairs = sides.map((_, side) => {
    const partners = gaps.slice(side * 2, side * 2 + 2)
    const count = partners.reduce((sum, p) => sum + p.count, 0)
    const total = partners.reduce((sum, p) => sum + (p.mean ?? 0) * p.count, 0)
    return { count, mean: count ? total / count : null }
  })
  return {
    points: points.length,
    completePoints,
    gaps: matchGaps.summary(),
    complete: all.complete,
    contacts: all.contacts,
    timed: all.timed ?? 0,
    timedShots: all.timedShots ?? 0,
    seconds: all.seconds ?? 0,
    pace: guideValue('M17', all),
    length: guideValue('M12', all)!,
    bands: sides[0].map((band) => band.total),
    pairIntervals: pairs,
    rallyWins: sides[0].map(({ total, tenths }, i) => ({
      total,
      tenths,
      pairs: sides.map((side) => ({ won: side[i].won, winRate: side[i].winRate })),
    })),
    players: facts.map((f, i) => ({
      gaps: gaps[i],
      own: f.own ?? 0,
      pairShots: f.pairShots ?? 0,
      share: guideValue('M19', f),
    })),
    types,
  }
}
export type RallySummary = NonNullable<ReturnType<typeof rallySummary>>
