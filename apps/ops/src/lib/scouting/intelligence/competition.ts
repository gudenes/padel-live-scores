import type { Snapshot } from './cache'
import type { HistoryMatch } from './data'

export type Competition = { circuit?: string; tiers?: string; tournament?: string }
export type Tournament = { id: string; name: string; level: string; scouted: number; total: number }
export const circuits = { premier: 'Premier Padel', fip: 'FIP', other: 'Other circuits' }
const premier = ['major', 'p1', 'p2', 'finals']
export function tierLabel(level: string) {
  return level === 'unclassified'
    ? 'Unclassified'
    : level
        .replaceAll('_', ' ')
        .replace(/\b(fip|p[12]|ppl|ii)\b/g, (word) => word.toUpperCase())
        .replace(/\b[a-z]/g, (c) => c.toUpperCase())
}
export function circuitFor(level: string) {
  return premier.includes(level) ? 'premier' : level.startsWith('fip') ? 'fip' : 'other'
}
export function readCompetition(q: URLSearchParams): Required<Competition> {
  const circuit = q.get('circuit') || ''
  const tiers = [
    ...new Set(
      q
        .getAll('tiers')
        .flatMap((v) => v.split(','))
        .filter(Boolean),
    ),
  ]
    .sort()
    .join(',')
  return { circuit, tiers, tournament: q.get('tournament') || '' }
}
export function validCompetition({ circuit, tiers, tournament }: Competition) {
  return (
    (!circuit || Object.hasOwn(circuits, circuit)) &&
    (!tiers || (tiers.length <= 512 && tiers.split(',').every((t) => /^[a-z0-9_-]{1,48}$/.test(t)))) &&
    (!tournament || /^[a-z0-9-]{1,80}$/i.test(tournament))
  )
}
export function competitionQuery(scope: Competition) {
  const q = new URLSearchParams()
  for (const k of ['circuit', 'tiers', 'tournament'] as const) if (scope[k]) q.set(k, scope[k]!)
  return q.toString()
}
export const resetCompetition = { circuit: '', tiers: '', tournament: '' }
export function levelsFor(levels: string[], circuit: string) {
  return levels
    .filter((l) => !circuit || circuitFor(l) === circuit)
    .sort((a, b) => (premier.indexOf(a) + 1 || 99) - (premier.indexOf(b) + 1 || 99) || a.localeCompare(b))
}

const levelOf = (m: HistoryMatch) => m.level?.toLowerCase() || 'unclassified'
const keyOf = (m: { manual: boolean; id: string }) => (m.manual ? 'manual:' : 'official:') + m.id

// Match detail sessions use the official match's tournament ID and tier.
// A manually entered label alone cannot identify a tournament edition.
export function competitionData(data: Snapshot, year: string, scope: Competition) {
  const { circuit, tiers, tournament } = scope
  const allowed = new Set(tiers?.split(',').filter(Boolean))
  const levels = new Set<string>()
  const editions = new Map<string, Tournament>()
  const history = data.history.filter((m) => {
    if (year && !m.date?.startsWith(year)) return false
    const level = levelOf(m)
    levels.add(level)
    if ((circuit && circuitFor(level) !== circuit) || (allowed.size && !allowed.has(level))) return false
    if (m.tournamentId) {
      let event = editions.get(m.tournamentId)
      if (!event) {
        event = { id: m.tournamentId, name: m.tournament, level, scouted: 0, total: 0 }
        editions.set(event.id, event)
      }
      event.total++
      if (m.scouted) event.scouted++
    }
    return !tournament || m.tournamentId === tournament
  })
  const restricted = !!(circuit || tiers || tournament)
  const ids = restricted ? new Set(history.map(keyOf)) : null
  const matches = data.matches.filter(
    (m) => (!year || m.date?.startsWith(year)) && (!ids || ids.has(keyOf(m))),
  )
  return {
    history,
    matches,
    restricted,
    options: {
      levels: [...levels],
      tournaments: [...editions.values()].sort(
        (a, b) => Number(!!b.scouted) - Number(!!a.scouted) || a.name.localeCompare(b.name),
      ),
    },
  }
}
export type CompetitionOptions = ReturnType<typeof competitionData>['options']
