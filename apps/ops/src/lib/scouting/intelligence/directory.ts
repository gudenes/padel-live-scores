import { poolGuide } from './guide-facts'
import { rateBenchmarks } from './rate-benchmarks'
import { directoryExtras } from './directory-extras'
import type { HistoryMatch } from './data'
import type { Snapshot } from './cache'
import { aggregate, pairKey, type Match, type Person } from './model'

type Stats = { total: number; recent: HistoryMatch[]; wins: boolean[] }
const indexes = new WeakMap<Snapshot, Map<string, ReturnType<typeof buildDirectory>>>()

// Build only requested scopes and bound retained seasons per snapshot.
export function directory(
  data: Snapshot,
  year: string,
  pairs: boolean,
  selection?: Pick<Snapshot, 'history' | 'matches'> & { key: string },
) {
  let scopes = indexes.get(data)
  if (!scopes) indexes.set(data, (scopes = new Map()))
  const key = JSON.stringify([year, pairs, selection?.key])
  const existing = scopes.get(key)
  if (existing) return existing
  const result = buildDirectory(selection ? { ...data, ...selection } : data, year, pairs)
  if (scopes.size >= 4) scopes.delete(scopes.keys().next().value!)
  scopes.set(key, result)
  return result
}

function keys(ids: (string | null)[], pairs: boolean) {
  if (!pairs) return ids.filter((id): id is string => !!id)
  return [ids.slice(0, 2), ids.slice(2, 4)]
    .filter((team): team is string[] => team.length === 2 && team.every(Boolean))
    .map(pairKey)
}

function buildDirectory(data: Snapshot, year: string, pairs: boolean) {
  const people = new Map(data.people.map((p) => [p.id, p]))
  const historyStats = new Map<string, Stats>()
  const byId = new Map<string, Match[]>()
  let matchCount = 0
  for (const m of data.history) {
    if (year && !m.date?.startsWith(year)) continue
    matchCount++
    for (const id of new Set(keys(m.playerIds, pairs))) {
      let stats = historyStats.get(id)
      if (!stats) historyStats.set(id, (stats = { total: 0, recent: [], wins: [] }))
      stats.total++
      if (
        stats.recent.length < 10 &&
        m.status === 'finished' &&
        (m.winner === 1 || m.winner === 2) &&
        m.date
      ) {
        const first = pairs ? id.split('~')[0] : id
        stats.recent.push(m)
        stats.wins.push(m.winner === Math.floor(m.playerIds.indexOf(first) / 2) + 1)
      }
    }
  }
  const peers = pairs ? undefined : rateBenchmarks()
  for (const match of data.matches) {
    if (year && !match.date?.startsWith(year)) continue
    peers?.record(match)
    for (const id of keys(
      match.players.map((p) => p.id),
      pairs,
    )) {
      let list = byId.get(id)
      if (!list) byId.set(id, (list = []))
      list.push(match)
    }
  }
  const records: { id: string; people: Person[] }[] = pairs
    ? [...historyStats.keys()].flatMap((id) => {
        const ids = id.split('~')
        return ids.every((i) => people.has(i)) ? [{ id, people: ids.map((i) => people.get(i)!) }] : []
      })
    : data.people.map((p) => ({ id: p.id, people: [p] }))
  // Some historical rosters repeat an ID. Keep the existing aggregate()
  // membership rules for those rows instead of changing totals in a speed fix.
  if (pairs)
    for (const record of records) {
      if (record.people[0].id === record.people[1].id) {
        const player = record.people[0].id
        byId.set(
          record.id,
          data.matches.filter(
            (m) => (!year || m.date?.startsWith(year)) && m.players.some((p) => p.id === player),
          ),
        )
        const own = data.history.filter(
          (m) => (!year || m.date?.startsWith(year)) && m.playerIds.includes(player),
        )
        const stats = historyStats.get(record.id)!
        stats.total = own.length
        stats.recent = own
          .filter((m) => m.status === 'finished' && (m.winner === 1 || m.winner === 2) && m.date)
          .slice(0, 10)
      }
    }
  const empty = aggregate([], [])
  const summaries = new Map(
    records.map((r) => {
      const list = byId.get(r.id)
      if (!list) return [r.id, empty] as const
      const summary = aggregate(
        list,
        r.people.map((p) => p.id),
      )
      return [
        r.id,
        pairs ? summary : { ...summary, guide: poolGuide(list, r.id), extra: directoryExtras(list, r.id) },
      ] as const
    }),
  )
  return { records, summaries, historyStats, matchCount, benchmarksFor: peers?.forPlayer }
}
