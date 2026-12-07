import type { Match } from '@/types/match'

export interface PplTournamentTeam { id: string; name: string; crest_url: string | null }
export interface PplTournamentTie {
  id: string
  tournament_id: string
  home: { team: PplTournamentTeam | null } | null
  away: { team: PplTournamentTeam | null } | null
}
export type PplTournamentMatch = Match & { tie_id?: string | null; tournament_id?: string; category?: string }
export interface PplTournamentConfrontation {
  key: string
  home: PplTournamentTeam
  away: PplTournamentTeam
  matches: PplTournamentMatch[]
}

/** Never infer franchise identity from a player's current roster or name. */
export function groupPplTournamentTies(matches: PplTournamentMatch[], ties: PplTournamentTie[], tournamentId: string, category: string) {
  const identities = new Map(ties.filter(t => t.tournament_id === tournamentId).map(t => [t.id, t]))
  const groups = new Map<string, PplTournamentConfrontation>()
  const unassigned: PplTournamentMatch[] = []
  for (const match of matches) {
    if (match.category !== category || (match.tournament_id && match.tournament_id !== tournamentId)) continue
    const tie = match.tie_id ? identities.get(match.tie_id) : null
    if (!tie?.home?.team || !tie.away?.team || tie.home.team.id === tie.away.team.id) {
      unassigned.push(match)
      continue
    }
    // One database tie can contain both categories. They have independent draws.
    const key = `${tie.id}:${category}:${match.round ?? ''}`
    const group = groups.get(key) ?? { key, home: tie.home.team, away: tie.away.team, matches: [] }
    if (!group.matches.some(m => m.id === match.id)) group.matches.push(match)
    groups.set(key, group)
  }
  const confrontations = [...groups.values()]
  for (const group of confrontations) group.matches.sort((a,b) => (a.scheduled_at ?? '').localeCompare(b.scheduled_at ?? '') || a.id.localeCompare(b.id))
  confrontations.sort((a,b) => (a.matches[0].scheduled_at ?? '').localeCompare(b.matches[0].scheduled_at ?? '') || a.key.localeCompare(b.key))
  return { confrontations, unassigned }
}

export function pplConfrontationScore(matches: Match[]): [number, number] | null {
  const decided = matches.filter(m => ['finished', 'ended', 'retired', 'walkover'].includes(m.status) && (m.winner_pair === 1 || m.winner_pair === 2))
  return decided.length ? [decided.filter(m => m.winner_pair === 1).length, decided.filter(m => m.winner_pair === 2).length] : null
}
