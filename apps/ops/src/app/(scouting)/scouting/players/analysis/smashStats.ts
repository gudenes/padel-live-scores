import type { Attempt } from '@/lib/scouting/intelligence/profile-analysis'
import { profileZones } from './profile-zones.mjs'
export type { Attempt }
export const lanes = ['Left', 'Middle', 'Right']

export function contactZones<T extends { cell: number }>(rows: T[]) {
  return profileZones.flatMap((depth, band) =>
    lanes.map((lane, column) => {
      const i = band * lanes.length + column
      return {
        i,
        depth,
        column,
        name: depth.label + ' · ' + lane.toLowerCase(),
        rows: rows.filter((p) => p.cell === i),
      }
    }),
  )
}
export type Zone = ReturnType<typeof stats> & { i: number; name: string }
export const smashOutcomes = [
  { id: 'winner', label: 'Winner', color: '#d6fa56' },
  { id: 'created', label: 'Opponent error', color: '#70ddf7' },
  { id: 'continued', label: 'In play', color: '#ff9965' },
  { id: 'counter', label: 'Counter-winner', color: '#c6a4ff' },
  { id: 'error', label: 'Smash error', color: '#ff577d' },
]
export const minimum = 15
export const percent = (value: number, total: number) =>
  total ? ((100 * value) / total).toFixed(1) + '%' : '—'
export function conversion(rows: Pick<Attempt, 'result'>[]) {
  const n = rows.length
  const winners = rows.filter((p) => p.result === 'winner').length
  const errors = rows.filter((p) => p.result === 'created').length
  const made = winners + errors
  return { n, made, winners, errors, rate: n ? made / n : 0 }
}

export function stats(rows: Attempt[]) {
  const points = new Map(rows.map((p) => [p.match + '/' + p.point, p.won]))
  const won = [...points.values()].filter(Boolean).length
  return { ...conversion(rows), points: points.size, won }
}

// Only compare distinct rates from zones that clear the sample threshold.
export function extremes(ranked: Zone[]) {
  if (ranked.length < 2 || ranked[0].rate === ranked[ranked.length - 1].rate) return []
  return [ranked[0], ranked[ranked.length - 1]]
}
