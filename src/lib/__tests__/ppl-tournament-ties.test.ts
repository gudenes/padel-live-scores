import { describe, expect, it } from 'vitest'
import { groupPplTournamentTies, pplConfrontationScore, type PplTournamentMatch, type PplTournamentTie } from '../ppl-tournament-ties'

const team = (id: string) => ({ id, name: id, crest_url: null })
const tie: PplTournamentTie = { id: 'tie', tournament_id: 'miami', home: { team: team('Mexico') }, away: { team: team('DC') } }
const match = (id: string, extra: Partial<PplTournamentMatch> = {}): PplTournamentMatch => ({ id, tie_id: 'tie', tournament_id: 'miami', category: 'men', round: 'Championship', status: 'finished', winner_pair: 2, scheduled_at: '2026-12-06T19:00:00Z', ...extra } as PplTournamentMatch)
describe('PPL tournament confrontations', () => {
  it('keeps independent genders and stages apart even when the database tie is shared', () => {
    const rows = [match('final'), match('women', { category: 'women' }), match('semi', { round: 'Semifinal' })]
    const men = groupPplTournamentTies(rows, [tie], 'miami', 'men')
    expect(men.confrontations.map(t => t.matches.map(m => m.id))).toEqual([['final'], ['semi']])
    expect(groupPplTournamentTies(rows, [tie], 'miami', 'women').confrontations[0].matches.map(m => m.id)).toEqual(['women'])
  })
  it('uses the recorded home/away identity and counts matches, not sets', () => {
    const rows = [match('one', { winner_pair: 1 }), match('two'), match('pending', { status: 'scheduled', winner_pair: 1 })]
    const group = groupPplTournamentTies(rows, [tie], 'miami', 'men').confrontations[0]
    expect([group.home.name, group.away.name]).toEqual(['Mexico', 'DC'])
    expect(pplConfrontationScore(group.matches)).toEqual([1, 1])
    expect(pplConfrontationScore([rows[2]])).toBeNull()
  })
  it('never combines another event or invents a team when the relationship is missing', () => {
    const result = groupPplTournamentTies([match('missing', { tie_id: null }), match('foreign', { tournament_id: 'vegas' })], [tie], 'miami', 'men')
    expect(result.confrontations).toEqual([])
    expect(result.unassigned.map(m => m.id)).toEqual(['missing'])
    expect(groupPplTournamentTies([match('one')], [{ ...tie, tournament_id: 'vegas' }], 'miami', 'men').unassigned).toHaveLength(1)
  })
  it('does not double-count a repeated row and retains fixtures with pending lineups', () => {
    const row = match('pending', { status: 'scheduled', winner_pair: null })
    const group = groupPplTournamentTies([row, row], [tie], 'miami', 'men').confrontations[0]
    expect(group.matches).toHaveLength(1)
    expect(pplConfrontationScore(group.matches)).toBeNull()
  })
})
