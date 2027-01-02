import { seasonMix, type Mix } from './season-mix'
import { playsFor, type Plays } from './plays'
import { directory } from '@/lib/scouting/intelligence/directory'
import type { Snapshot } from '@/lib/scouting/intelligence/cache'
import {
  formatPlayerMetric,
  metricValue,
  type MetricKey,
  type PlayerSummary,
} from '@/lib/scouting/intelligence/player-metrics'
import { guideDetails, isGuide } from '@/lib/scouting/intelligence/guide-metrics'
import type { Person } from '@/lib/scouting/intelligence/model'
import { catalog } from './catalog'

export type PlayerExamples = {
  year: string
  portraits: Record<string, Person>
  players: {
    person: Person
    matches: number
    recent: boolean[]
    plays: Plays
    values: Partial<Record<MetricKey, { value: string; context: string; calc: string; mix?: Mix }>>
  }[]
}

export function playerExamples(data: Snapshot): PlayerExamples {
  // Prefer a season with substantial coverage when a new season has just started.
  const seasons = new Map<string, number>()
  for (const m of data.matches)
    if (!m.manual && m.date && m.winner) {
      const year = m.date.slice(0, 4)
      seasons.set(year, 1 + (seasons.get(year) ?? 0))
    }
  const year = [...seasons].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0]
  if (!year) return { year: '', players: [], portraits: {} }
  const { records, summaries, historyStats } = directory(data, year, false, {
    key: 'home-official-' + year,
    history: data.history.filter((h) => !h.manual),
    matches: data.matches.filter((m) => !m.manual),
  })
  const eligible = records
    .filter((r) => r.people[0].avatar_url && summaries.get(r.id)?.matches)
    .sort((a, b) => summaries.get(b.id)!.matches - summaries.get(a.id)!.matches)
  const men = eligible.filter((r) => r.people[0].category === 'men')
  const women = eligible.filter((r) => r.people[0].category === 'women')
  const chosen = [men[0], men[1], women[0], women[1]].filter(Boolean)
  const players = chosen.map(({ id, people }) => {
    const { name, avatar_url, country, ranking, category } = people[0]
    const summary: PlayerSummary = summaries.get(id)!
    const history = historyStats.get(id)
    const values: PlayerExamples['players'][number]['values'] = {}
    for (const g of catalog)
      for (const { key } of g.items) {
        const val = metricValue(key, people, summary, history?.total ?? 0, history?.wins ?? [])
        if (val === null) continue
        const details = isGuide(key) ? guideDetails(key, summary.guide) : null
        const context =
          key === 'rank'
            ? 'Current world ranking'
            : key === 'matches'
              ? 'All official fixtures'
              : key === 'form'
                ? 'Last ten completed results'
                : (details?.scope ?? summary.matches + ' scouted matches')
        values[key] = {
          value: formatPlayerMetric(key, summary, val),
          context,
          calc: details?.calc ?? '',
          mix: seasonMix(key, summary, history?.wins ?? []),
        }
      }
    return {
      person: { id, name, avatar_url, country, ranking, category },
      matches: summary.matches,
      recent: [...(history?.wins ?? [])].reverse(),
      plays: playsFor(
        data.matches,
        id,
        year,
        history?.recent.map((m) => m.id),
      ),
      values,
    }
  })
  // Send each portrait once, even when multiple metrics refer to the same match.
  const ids = new Set(players.flatMap((p) => Object.values(p.plays).flatMap((play) => play.players)))
  const portraits: Record<string, Person> = {}
  for (const m of data.matches)
    for (const { id, name, avatar_url, country, ranking, category } of m.players) {
      if (ids.delete(id)) portraits[id] = { id, name, avatar_url, country, ranking, category }
    }
  return { year, players, portraits }
}
