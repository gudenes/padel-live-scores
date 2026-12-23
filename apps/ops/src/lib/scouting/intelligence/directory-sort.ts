import type { Person, Summary } from './model'
import { metrics, metricValue } from './player-metrics'
export const sortColumns = { name: { label: 'Player name', direction: 'asc' }, ...metrics } as const
export type SortKey = keyof typeof sortColumns
export function parseDirectorySort(value: string) {
  const [raw, direction] = value.split(':')
  const key: SortKey = Object.hasOwn(sortColumns, raw) ? (raw as SortKey) : 'scouted'
  return {
    key,
    direction: direction === 'asc' || direction === 'desc' ? direction : sortColumns[key].direction,
  }
}
export function validDirectorySort(value: string) {
  const [key, direction, ...extra] = value.split(':')
  return (
    Object.hasOwn(sortColumns, key) &&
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
  key: SortKey,
  people: Person[],
  s: Summary,
  total: number,
  recent: boolean[],
): string | number | null {
  return key === 'name' ? people.map((p) => p.name).join(' / ') : metricValue(key, people, s, total, recent)
}
