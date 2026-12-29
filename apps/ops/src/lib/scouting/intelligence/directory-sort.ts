import type { Person, Summary } from './model'
import { rallyBands, rallyLength } from './rally-length'
import { metrics, metricValue, type PlayerSummary } from './player-metrics'
export const sortColumns = { name: { label: 'Player name', direction: 'asc' }, ...metrics } as const
export type SortKey = keyof typeof sortColumns

// These are sort options on the composite Rallies columns, not new guide metrics.
export const rallyWinColumns = [
  { key: 'rallyWinAll', label: 'Complete rallies' },
  { key: 'rallyWin0to4', label: rallyBands[0] + ' shots' },
  { key: 'rallyWin5to9', label: rallyBands[1] + ' shots' },
  { key: 'rallyWin10to14', label: rallyBands[2] + ' shots' },
  { key: 'rallyWin15to19', label: rallyBands[3] + ' shots' },
  { key: 'rallyWin20plus', label: rallyBands[4] + ' shots' },
] as const
type RallySortKey = (typeof rallyWinColumns)[number]['key']
export function isRallySort(key: string): key is RallySortKey {
  return rallyWinColumns.some((column) => column.key === key)
}
export function sortLabel(key: SortKey | RallySortKey) {
  if (!isRallySort(key)) return sortColumns[key].label
  return 'Pair win rate · ' + rallyWinColumns.find((column) => column.key === key)!.label
}

export function parseDirectorySort(value: string) {
  const [raw, direction] = value.split(':')
  const key = isRallySort(raw) ? raw : Object.hasOwn(sortColumns, raw) ? (raw as SortKey) : 'scouted'
  const defaultDirection = isRallySort(key) ? 'desc' : sortColumns[key].direction
  return {
    key,
    direction: direction === 'asc' || direction === 'desc' ? direction : defaultDirection,
  }
}
export function validDirectorySort(value: string) {
  const [key, direction, ...extra] = value.split(':')
  return (
    (Object.hasOwn(sortColumns, key) || isRallySort(key)) &&
    !extra.length &&
    (!direction || direction === 'asc' || direction === 'desc')
  )
}
export function compareValues(a: string | number | null, b: string | number | null, direction: string) {
  if (a === null) return b === null ? 0 : 1
  if (b === null) return -1
  return (
    (typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : Number(a) - Number(b)) *
    (direction === 'asc' ? 1 : -1)
  )
}
export function directorySortValue(
  key: SortKey | RallySortKey,
  people: Person[],
  s: Summary,
  total: number,
  recent: boolean[],
): string | number | null {
  if (isRallySort(key)) {
    const facts = (s as PlayerSummary).guide
    const bands = rallyLength(facts)
    if (!bands || !facts) return null
    if (key === 'rallyWinAll') return (100 * (facts.completeW ?? 0)) / facts.complete
    return bands[rallyWinColumns.findIndex((column) => column.key === key) - 1].winRate
  }
  return key === 'name' ? people.map((p) => p.name).join(' / ') : metricValue(key, people, s, total, recent)
}
