import { describe, expect, it } from 'vitest'
import { resolvePplPairTeam, type PplSeasonIdentity, type PplTeamIdentity } from '../ppl-team-identity'

const seasons: PplSeasonIdentity[] = [
  { id: 'home-2025', team_id: 'home', league: 'ppl', season_year: 2025 },
  { id: 'away-2025', team_id: 'away', league: 'ppl', season_year: 2025 },
  { id: 'home-2026-ii', team_id: 'home', league: 'ppl-ii', season_year: 2026 },
]
const teams: PplTeamIdentity[] = [
  { id: 'home', source: 'ppl', external_id: 'home', name: 'Home', crest_url: null },
  { id: 'away', source: 'ppl', external_id: 'away', name: 'Away', crest_url: null },
]
const input = {
  pair: 1 as const, tournamentId: 'event', level: 'ppl',
  tie: { tournament_id: 'event', home_team_season_id: 'home-2025', away_team_season_id: 'away-2025' },
  seasons, teams,
}

describe('PPL team identity for match pairs', () => {
  it('resolves the home and away pair against the recorded seasons', () => {
    expect(resolvePplPairTeam(input)?.team.id).toBe('home')
    expect(resolvePplPairTeam({ ...input, pair: 2 })?.team.id).toBe('away')
    expect(resolvePplPairTeam(input)?.season.season_year).toBe(2025)
  })
  it('does not mix PPL and PPL II', () => {
    expect(resolvePplPairTeam({ ...input, level: 'ppl_ii' })).toBeNull()
  })
  it('does not guess when relationships are missing or ambiguous', () => {
    expect(resolvePplPairTeam({ ...input, tie: null })).toBeNull()
    expect(resolvePplPairTeam({ ...input, tournamentId: 'different' })).toBeNull()
    expect(resolvePplPairTeam({ ...input, seasons: [seasons[0]] })).toBeNull()
    expect(resolvePplPairTeam({ ...input, seasons: [...seasons, seasons[0]] })).toBeNull()
  })
})
