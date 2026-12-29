import {
  competitionData,
  competitionQuery,
  readCompetition,
  validCompetition,
} from '@/lib/scouting/intelligence/competition'
import { poolGuide } from '@/lib/scouting/intelligence/guide-facts'
import { winnerAssists } from '@/lib/scouting/intelligence/winner-assists'
import { playerTactics } from '@/lib/scouting/intelligence/player-tactics'
import { accessUnavailableResponse } from '@/lib/access-unavailable'
import { directory } from '@/lib/scouting/intelligence/directory'
import { currentSeason } from '@/lib/scouting/intelligence/season'
import {
  parseDirectorySort,
  directorySortValue,
  compareValues,
} from '@/lib/scouting/intelligence/directory-sort'
import { auth } from '@/lib/auth'
import { canViewReports } from '@/lib/scouting-permissions'
import { intelligenceData } from '@/lib/scouting/intelligence/data'
import { aggregate, pairKey } from '@/lib/scouting/intelligence/model'
import { countryRanking } from '@/lib/scouting/intelligence/country-ranking'
import { benchmarks } from '@/lib/scouting/intelligence/benchmarks'
import { parsePlayerRules, matchesPlayerRules } from '@/lib/scouting/intelligence/player-views'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const session = await auth()
  if (session?.accessUnavailable) return accessUnavailableResponse()
  if (!canViewReports(session?.user))
    return Response.json({ error: 'Sign in with scouting access.' }, { status: 401 })
  const q = new URL(request.url).searchParams
  const scope = readCompetition(q)
  if (!validCompetition(scope))
    return Response.json({ error: 'Invalid competition filters.' }, { status: 400 })
  let rules
  try {
    rules = q.has('rules') ? parsePlayerRules(q.get('rules')!) : null
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Invalid view rules.' }, { status: 400 })
  }
  try {
    const data = await intelligenceData()
    const { people, history: allHistory, excluded } = data,
      year = q.get('year') ?? currentSeason(),
      query = (q.get('q') ?? '').toLocaleLowerCase(),
      gender = q.get('gender') ?? '',
      watched = new Set((q.get('watched') ?? '').split(','))
    const years = [...new Set(allHistory.map((m) => m.date?.slice(0, 4)).filter(Boolean))].sort().reverse()
    const { history, matches, options, restricted } = competitionData(data, year, scope)
    if (q.get('competitionOnly') === '1')
      return Response.json(options, { headers: { 'Cache-Control': 'private, no-store' } })
    const belongs = (m: (typeof history)[number], ids: string[]) =>
      ids.every((id) => m.playerIds.includes(id)) &&
      (ids.length !== 2 ||
        Math.floor(m.playerIds.indexOf(ids[0]) / 2) === Math.floor(m.playerIds.indexOf(ids[1]) / 2))
    const ids = (q.get('player') ?? '').split('~').filter(Boolean)
    if (ids.length) {
      if (ids.length > 2 || ids.some((id) => !people.some((p) => p.id === id)))
        return Response.json({ error: 'Player not found.' }, { status: 404 })
      const selected = matches.filter(
        (m) =>
          ids.every((id) => m.players.some((p) => p.id === id)) &&
          (ids.length !== 2 ||
            pairKey(
              m.players
                .slice(
                  m.players.findIndex((p) => p.id === ids[0]) < 2 ? 0 : 2,
                  m.players.findIndex((p) => p.id === ids[0]) < 2 ? 2 : 4,
                )
                .map((p) => p.id),
            ) === pairKey(ids)),
      )
      if (q.get('shotLocations') === '1' && ids.length === 1) {
        const { profileLocations } = await import('@/lib/scouting/intelligence/profile-locations')
        const court = await profileLocations(selected, ids[0])
        return Response.json(court, { headers: { 'Cache-Control': 'private, no-store' } })
      }
      const selectedHistory = history.filter((m) => belongs(m, ids))
      if (q.get('analysis') === '1' && ids.length === 1) {
        const { profileAnalysis } = await import('@/lib/scouting/intelligence/profile-source')
        return Response.json(await profileAnalysis(ids[0], selected), {
          headers: { 'Cache-Control': 'private, no-store' },
        })
      }
      const partners = new Map<string, number>()
      for (const m of selectedHistory) {
        const i = m.playerIds.indexOf(ids[0]),
          id = m.playerIds[i ^ 1]
        if (id && people.some((p) => p.id === id)) partners.set(id, (partners.get(id) ?? 0) + 1)
      }
      return Response.json(
        {
          people: ids.map((id) => {
            const p = people.find((p) => p.id === id)!
            return { ...p, countryRanking: countryRanking(p, people) }
          }),
          summary: aggregate(matches, ids),
          winnerAssists: ids.length === 1 ? winnerAssists(poolGuide(selected, ids[0])) : undefined,
          benchmarks: benchmarks(
            matches,
            ids.map((id) => people.find((p) => p.id === id)!),
          ),
          tactics: ids.length === 1 ? playerTactics(selected, ids[0]) : undefined,
          matches: selected.map((m) => ({ ...m, tactics: undefined })),
          history: selectedHistory,
          competition: options,
          partners: [...partners].map(([id, count]) => ({ person: people.find((p) => p.id === id), count })),
          years,
          excluded,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }
    const pairs = q.get('view') === 'pairs'
    const { records, summaries, historyStats, matchCount, benchmarksFor } = directory(
      data,
      year,
      pairs,
      restricted ? { key: competitionQuery(scope), matches, history } : undefined,
    )
    const filtered = records.filter(
      (r) =>
        (!restricted || historyStats.has(r.id) || !!summaries.get(r.id)?.matches) &&
        (!rules ||
          pairs ||
          r.people.every((p) =>
            matchesPlayerRules(p, rules, {
              summary: summaries.get(r.id)!,
              total: historyStats.get(r.id)?.total ?? 0,
              recent: historyStats.get(r.id)?.wins ?? [],
            }),
          )) &&
        r.people.some((p) => p.name.toLocaleLowerCase().includes(query)) &&
        (!gender || r.people.every((p) => p.category === gender)) &&
        (q.get('filter') !== 'watch' || r.people.some((p) => watched.has(p.id))) &&
        (q.get('filter') !== 'scouted' || summaries.get(r.id)!.matches > 0),
    )
    if (q.get('countOnly') === '1')
      return Response.json({ count: filtered.length }, { headers: { 'Cache-Control': 'no-store' } })
    const sort = parseDirectorySort(q.get('sort') ?? 'scouted')
    const values = new Map(
      filtered.map((r) => [
        r.id,
        directorySortValue(
          sort.key,
          r.people,
          summaries.get(r.id)!,
          historyStats.get(r.id)?.total ?? 0,
          historyStats.get(r.id)?.wins ?? [],
        ),
      ]),
    )
    filtered.sort(
      (a, b) =>
        compareValues(values.get(a.id)!, values.get(b.id)!, sort.direction) || a.id.localeCompare(b.id),
    )

    const page = Math.max(
        1,
        Math.min(Math.ceil(filtered.length / 24) || 1, Math.floor(Number(q.get('page'))) || 1),
      ),
      count = filtered.length,
      scouted = filtered.filter((r) => summaries.get(r.id)!.matches).length
    return Response.json(
      {
        rows: filtered.slice((page - 1) * 24, page * 24).map((r) => ({
          ...r,
          summary: summaries.get(r.id),
          benchmarks: summaries.get(r.id)?.matches ? benchmarksFor?.(r.people[0]) : undefined,
          totalMatches: historyStats.get(r.id)?.total ?? 0,
          recentForm: (historyStats.get(r.id)?.recent ?? []).map((m) => ({
            id: m.id,
            manual: m.manual,
            date: m.date,
            tournament: m.tournament,
            score: m.score,
            names: m.names,
            countries: m.countries,
            tournamentId: m.tournamentId,
            tournamentCountry: m.tournamentCountry,
            tournamentStart: m.tournamentStart,
            tournamentEnd: m.tournamentEnd,
            level: m.level,
            winner: m.winner,
            tiebreaks: m.tiebreaks ?? undefined,
            round: m.round,
            won: m.winner === Math.floor(m.playerIds.indexOf(r.people[0].id) / 2) + 1,
          })),
        })),
        count,
        scouted,
        page,
        years,
        excluded,
        matchCount,
        competition: options,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    console.error('Scouting intelligence load failed', e instanceof Error ? e.message : e)
    return Response.json({ error: 'Player analysis could not be loaded. Please retry.' }, { status: 503 })
  }
}
