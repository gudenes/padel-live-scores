import type { SupabaseClient } from '@supabase/supabase-js'
import type { Match, Player } from '@/types/match'
import { levelToLeague, type PplLevel } from './ppl-hub'
import { MATCH_FETCH_SELECT, normalizeFetchedMatch, type FetchedMatchRow } from './match-fetch'

interface Season { id: string; team_id: string; league: string; season_year: number | null }
interface Team { id: string; name: string; external_id: string | null; crest_url: string | null }
interface Event { id: string; name: string; level: string; starts_at: string | null; ends_at: string | null }
interface Tie { id: string; tournament_id: string; stage: string | null; scheduled_at: string | null; home_team_season_id: string; away_team_season_id: string }
interface Membership { player_id: string; roster_rank: number | null; player: Player | null }
export interface PplDialogTie { tie: Tie; season: Season; opponent: Team | null; event: Event; matches: Match[] }
export interface PplDialogData { team: Team; rosterSeason: Season | null; roster: Player[]; ties: PplDialogTie[] }

// Supabase applies a server-side page cap. Every query uses a stable unique
// sort and keeps fetching until a short page instead of silently truncating.
async function pages<T>(get: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const all: T[] = []
  const size = 500
  for (let from = 0; ; from += size) {
    const response = await get(from, from + size - 1)
    if (response.error) throw new Error(response.error.message)
    const rows = response.data as T[] | null
    if (!rows) throw new Error('No data returned')
    all.push(...rows)
    if (rows.length < size) return all
  }
}

/** Reads public rows only. rosterSeasonId is the exact season from the entry point. */
export async function fetchPplDialog(client: SupabaseClient, teamId: string, level: PplLevel, rosterSeasonId: string): Promise<PplDialogData> {
  const league = levelToLeague(level)
  const teamResult = await client.from('teams').select('id,name,external_id,crest_url').eq('id', teamId).eq('source', 'ppl').maybeSingle()
  if (teamResult.error) throw new Error(teamResult.error.message)
  if (!teamResult.data) throw new Error('Team not found')
  const [seasons, divisionSeasons, teams, events] = await Promise.all([
    pages<Season>((a,b) => client.from('team_seasons').select('id,team_id,league,season_year').eq('team_id', teamId).eq('league', league).order('id').range(a,b)),
    pages<Season>((a,b) => client.from('team_seasons').select('id,team_id,league,season_year').eq('league', league).order('id').range(a,b)),
    pages<Team>((a,b) => client.from('teams').select('id,name,external_id,crest_url').eq('source', 'ppl').order('id').range(a,b)),
    pages<Event>((a,b) => client.from('tournaments').select('id,name,level,starts_at,ends_at').eq('level',level).order('id').range(a,b)),
  ])
  const rosterSeason = seasons.find(s => s.id === rosterSeasonId) ?? null
  const rosterRows = rosterSeason ? await pages<Membership>((a,b) => client.from('team_memberships').select('player_id,roster_rank,player:players(id,external_id,name,display_name,country,avatar_url)').eq('team_season_id',rosterSeason.id).order('player_id').range(a,b)) : []
  const seen = new Set<string>()
  const roster = rosterRows.sort((a,b) => (a.roster_rank ?? 999999) - (b.roster_rank ?? 999999) || a.player_id.localeCompare(b.player_id)).flatMap(row => {
    if (!row.player || seen.has(row.player_id)) return []
    seen.add(row.player_id)
    return [row.player]
  })
  const eventsById = new Map(events.map(e => [e.id,e]))
  const seasonById = new Map(divisionSeasons.map(s => [s.id,s]))
  const teamById = new Map(teams.map(t => [t.id,t]))
  const tieMap = new Map<string, { tie: Tie; season: Season }>()
  for (const season of seasons) {
    const ties = await pages<Tie>((a,b) => client.from('league_ties').select('id,tournament_id,stage,scheduled_at,home_team_season_id,away_team_season_id').or(`home_team_season_id.eq.${season.id},away_team_season_id.eq.${season.id}`).order('id').range(a,b))
    for (const tie of ties) {
      if (!eventsById.has(tie.tournament_id) || !seasonById.has(tie.home_team_season_id) || !seasonById.has(tie.away_team_season_id)) continue
      if (tie.home_team_season_id === tie.away_team_season_id) continue
      const opponentId = tie.home_team_season_id === season.id ? tie.away_team_season_id : tie.home_team_season_id
      const opponentSeason = seasonById.get(opponentId)
      if (!opponentSeason || opponentSeason.team_id === season.team_id) continue
      if (season.season_year != null && opponentSeason.season_year != null && season.season_year !== opponentSeason.season_year) continue
      tieMap.set(tie.id, { tie, season })
    }
  }
  const ties: PplDialogTie[] = []
  for (const {tie, season} of tieMap.values()) {
    const matches = await pages<Match>((a,b) => client.from('matches').select(MATCH_FETCH_SELECT).eq('tie_id',tie.id).order('id').range(a,b))
    // PPL's existing policy hides match cards without four confirmed players.
    const completeMatches = matches.filter(m => m.pair1_player1 && m.pair1_player2 && m.pair2_player1 && m.pair2_player2).map(m => { const normalized = normalizeFetchedMatch(m as unknown as FetchedMatchRow); return { ...normalized, sets: (normalized.sets ?? []).filter(set => set.pair1_games != null && set.pair2_games != null) } })
    const otherId = tie.home_team_season_id === season.id ? tie.away_team_season_id : tie.home_team_season_id
    const otherSeason = seasonById.get(otherId)
    ties.push({ tie, season, opponent: otherSeason ? teamById.get(otherSeason.team_id) ?? null : null, event: eventsById.get(tie.tournament_id)!, matches: completeMatches })
  }
  ties.sort((a,b) => (b.event.ends_at ?? b.event.starts_at ?? '').localeCompare(a.event.ends_at ?? a.event.starts_at ?? '') || (b.tie.scheduled_at ?? '').localeCompare(a.tie.scheduled_at ?? '') || a.tie.id.localeCompare(b.tie.id))
  return { team: teamResult.data as Team, rosterSeason, roster, ties }
}
