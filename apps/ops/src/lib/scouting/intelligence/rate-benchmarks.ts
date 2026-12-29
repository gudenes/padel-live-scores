import { rallyBands } from './rally-length'
import { courtPosition } from './benchmarks'
import { setOutcomes } from './directory-extras'
import type { MetricKey } from './player-metrics'
import type { Match, Person } from './model'

type Counts = [number, number]
type BenchmarkKey = MetricKey | `rallyWins-${number}` | `rallyWinners-${number}` | 'completeWins'
type Pool = Partial<Record<BenchmarkKey, Counts>>
export type RateBenchmarks = Partial<
  Record<BenchmarkKey, { numerator: number; denominator: number; side?: 'left' | 'right' }>
>

function add(pool: Pool, key: BenchmarkKey, n: number, d: number) {
  if (!(d > 0) || !Number.isFinite(n)) return
  const pair = (pool[key] ??= [0, 0])
  pair[0] += n
  pair[1] += d
}

// One pass per cached season. Store each pair’s contribution against both players
// so excluding either player removes that pair, but keeps the opposing pair.
export function rateBenchmarks() {
  const cohorts = new Map<string, Pool>()
  const excluded = new Map<string, Pool>()
  function pool(map: Map<string, Pool>, key: string) {
    let entry = map.get(key)
    if (!entry) map.set(key, (entry = {}))
    return entry
  }
  function record(m: Match) {
    if (m.manual || m.partial || !m.winner) return
    for (const [index, p] of m.players.entries()) {
      const side = courtPosition(p.side)
      if (!p.category || !side) continue
      const s = m.stats[index]
      const facts = m.tactics?.guide?.[index]
      for (const dest of [pool(cohorts, p.category + ':' + side), pool(excluded, p.id)]) {
        if (facts) {
          add(dest, 'M06', facts.direct, facts.own)
          rallyBands.forEach((_, i) => {
            add(dest, `rallyWinners-${i}`, facts['b' + i + 'Direct'], facts['b' + i + 'Own'])
          })
        }
        add(dest, 'smash', s.smashWinners, s.smashes)
        add(dest, 'smashEffect', s.smashPointsWon, s.smashes)
        add(dest, 'smashErrorRate', s.smashErrors, s.smashes)
        add(dest, 'recoveredRate', s.smashRecoveredByRival, s.smashes)
      }
    }
    for (const [offset, team] of [
      [0, 'a'],
      [2, 'b'],
    ] as const) {
      const first = m.players[offset],
        second = m.players[offset + 1]
      if (!first?.category || first.category !== second?.category) continue
      // Both partners carry the same rally outcomes. Pool one copy per pair.
      const facts = m.tactics?.guide?.[offset]
      const breaks = m.breaks[team]
      const sets = setOutcomes(m, team)
      const points = m.points.reduce((count, p) => count + Number(p?.winner === team), 0)
      const destinations = new Set([
        pool(cohorts, first.category),
        pool(excluded, first.id),
        pool(excluded, second.id),
      ])
      for (const dest of destinations) {
        if (facts) {
          add(dest, 'completeWins', facts.completeW ?? 0, facts.complete)
          rallyBands.forEach((_, i) => {
            add(dest, `rallyWins-${i}`, facts['b' + i + 'W'] ?? 0, facts['b' + i])
          })
        }
        add(dest, 'winRate', Number(m.winner === team), 1)
        add(dest, 'breaks', breaks.won, breaks.total)
        add(dest, 'saved', breaks.saved, breaks.faced)
        add(dest, 'pointRate', points, m.points.length)
        add(dest, 'tiebreak', sets.tiesWon, sets.ties)
        add(dest, 'thirds', sets.thirdsWon, sets.thirds)
        add(dest, 'sets', sets.setsWon, sets.sets)
        add(dest, 'comebacks', sets.comebacks, sets.firstLost)
        for (const d of m.deciders) {
          add(dest, d.rule === 'star-point' ? 'stars' : 'golden', d[team], d.total)
          add(dest, 'deciders', d[team], d.total)
        }
      }
    }
  }
  function forPlayer(player: Person): RateBenchmarks | undefined {
    const own = excluded.get(player.id)
    if (!player.category) return
    const result: RateBenchmarks = {}
    const position = courtPosition(player.side)
    for (const side of [undefined, position] as const) {
      if (side === null) continue
      const group = cohorts.get(player.category + (side ? ':' + side : ''))
      if (!group) continue
      for (const key of Object.keys(group) as BenchmarkKey[]) {
        const [num, den] = group[key]!
        const [n, d] = own?.[key] ?? [0, 0]
        if (den > d) result[key] = { numerator: num - n, denominator: den - d, side }
      }
    }
    return result
  }
  return { record, forPlayer }
}
