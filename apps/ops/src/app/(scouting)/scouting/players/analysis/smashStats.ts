import type { Attempt } from '@/lib/scouting/intelligence/profile-analysis'
export type { Attempt }
export type Zone = ReturnType<typeof stats> & { i: number; name: string }
export const minimum = 15
export const percent = (value: number, total: number) =>
  total ? ((100 * value) / total).toFixed(1) + '%' : '—'
export function stats(rows: Attempt[]) {
  const n = rows.length
  const winners = rows.filter((p) => p.result === 'winner').length
  const errors = rows.filter((p) => p.result === 'created').length
  const made = winners + errors
  const points = new Map(rows.map((p) => [p.match + '/' + p.point, p.won]))
  const won = [...points.values()].filter(Boolean).length
  return { n, made, winners, errors, points: points.size, won, rate: n ? made / n : 0 }
}

// Only compare distinct rates from zones that clear the sample threshold.
export function extremes(ranked: Zone[]) {
  if (ranked.length < 2 || ranked[0].rate === ranked[ranked.length - 1].rate) return []
  return [ranked[0], ranked[ranked.length - 1]]
}
