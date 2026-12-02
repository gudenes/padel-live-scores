import type { PplLevel } from './ppl-hub'

/** The match record identifies a tie, whose sides identify the historical team seasons. */
export interface PplTieIdentity {
  tournament_id: string
  home_team_season_id: string
  away_team_season_id: string
}
export interface PplSeasonIdentity {
  id: string
  team_id: string
  league: string | null
  season_year: number | null
}
export interface PplTeamIdentity {
  id: string
  source: string | null
  external_id: string | null
  name: string
  crest_url: string | null
}

/** Resolve exclusively via the match's recorded tie and team-season relationships. */
export function resolvePplPairTeam(input: {
  pair: 1 | 2
  tournamentId: string
  level: string | null
  tie: PplTieIdentity | null
  seasons: PplSeasonIdentity[]
  teams: PplTeamIdentity[]
}): { team: PplTeamIdentity; season: PplSeasonIdentity; level: PplLevel } | null {
  const { pair, tournamentId, level, tie, seasons, teams } = input
  if ((level !== 'ppl' && level !== 'ppl_ii') || !tie || tie.tournament_id !== tournamentId) return null
  if (!tie.home_team_season_id || !tie.away_team_season_id || tie.home_team_season_id === tie.away_team_season_id) return null
  const league = level === 'ppl_ii' ? 'ppl-ii' : 'ppl'
  const seasonId = pair === 1 ? tie.home_team_season_id : tie.away_team_season_id
  const matchingSeasons = seasons.filter(s => s.id === seasonId && s.league === league)
  const otherId = pair === 1 ? tie.away_team_season_id : tie.home_team_season_id
  const other = seasons.filter(s => s.id === otherId && s.league === league)
  if (matchingSeasons.length !== 1 || other.length !== 1 || matchingSeasons[0].team_id === other[0].team_id) return null
  if (matchingSeasons[0].season_year != null && other[0].season_year != null && matchingSeasons[0].season_year !== other[0].season_year) return null
  const matchingTeams = teams.filter(t => t.id === matchingSeasons[0].team_id && t.source === 'ppl' && !!t.external_id)
  const otherTeams = teams.filter(t => t.id === other[0].team_id && t.source === 'ppl')
  if (matchingTeams.length !== 1 || otherTeams.length !== 1) return null
  return { team: matchingTeams[0], season: matchingSeasons[0], level }
}
