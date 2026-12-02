import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchPplDialog } from '../ppl-dialog-data'

type Row = Record<string, unknown>
function fakeClient(tables: Record<string, Row[]>, failing?: string) {
  return { from(name: string) {
    let rows = [...(tables[name] ?? [])]
    let offset = 0, limit = Infinity
    const query = {
      select() { return query },
      eq(key: string, val: unknown) { rows = rows.filter(r => r[key] === val); return query },
      or(value: string) { const [first,second] = value.split(',').map(x => x.split('.eq.')); rows = rows.filter(r => r[first[0]] === first[1] || r[second[0]] === second[1]); return query },
      order(key: string) { rows.sort((a,b) => String(a[key]).localeCompare(String(b[key]))); return query },
      range(from: number, to: number) { offset = from; limit = to + 1; return query },
      maybeSingle() { return Promise.resolve({data: rows[0] ?? null, error: name === failing ? {message:'failed'} : null}) },
      then(resolve: (x: unknown) => void) { return Promise.resolve({data:rows.slice(offset,limit),error:name === failing ? {message:'failed'} : null}).then(resolve) },
    }
    return query
  }} as unknown as SupabaseClient
}
const player = (id: string) => ({id,external_id:id,name:id,display_name:null,country:null,avatar_url:null})
const data: Record<string, Row[]> = {
  teams: [{id:'a',name:'Alpha',external_id:'a',source:'ppl',crest_url:null},{id:'b',name:'Beta',external_id:'b',source:'ppl',crest_url:null}],
  team_seasons: [{id:'a25',team_id:'a',league:'ppl',season_year:2025},{id:'b25',team_id:'b',league:'ppl',season_year:2025},{id:'a26',team_id:'a',league:'ppl',season_year:2026},{id:'b26',team_id:'b',league:'ppl',season_year:2026},{id:'ii',team_id:'a',league:'ppl-ii',season_year:2026}],
  team_memberships: [{team_season_id:'a25',player_id:'p1',roster_rank:1,player:player('p1')},{team_season_id:'a26',player_id:'p2',roster_rank:1,player:player('p2')}],
  tournaments: [{id:'e25',name:'Old',level:'ppl',starts_at:'2025-01-01',ends_at:'2025-01-03'},{id:'e26',name:'New',level:'ppl',starts_at:'2026-01-01',ends_at:'2026-01-03'}],
  league_ties: [{id:'old',tournament_id:'e25',stage:'F',scheduled_at:null,home_team_season_id:'a25',away_team_season_id:'b25'},{id:'new',tournament_id:'e26',stage:'F',scheduled_at:null,home_team_season_id:'b26',away_team_season_id:'a26'}],
  matches: [{id:'m1',tie_id:'old',pair1_player1:player('1'),pair1_player2:player('2'),pair2_player1:player('3'),pair2_player2:player('4'),sets:[]},{id:'m2',tie_id:'new',pair1_player1:null,pair1_player2:null,pair2_player1:null,pair2_player2:null,sets:[]}],
}
describe('PPL dialog data', () => {
  it('uses the requested roster while including both historical seasons', async () => {
    const result = await fetchPplDialog(fakeClient(data),'a','ppl','a25')
    expect(result.roster.map(p => p.id)).toEqual(['p1'])
    expect(result.ties.map(t => t.tie.id)).toEqual(['new','old'])
    expect(result.ties.map(t => t.opponent?.id)).toEqual(['b','b'])
    expect(result.ties[0].matches).toHaveLength(0)
    expect(result.ties[1].matches).toHaveLength(1)
  })
  it('does not guess a roster from another division', async () => {
    const result = await fetchPplDialog(fakeClient(data),'a','ppl','ii')
    expect(result.rosterSeason).toBeNull()
    expect(result.roster).toEqual([])
  })
  it('loads events beyond the first page', async () => {
    const filler = Array.from({ length: 600 }, (_, i) => ({ id: `a${String(i).padStart(4, '0')}`, name: 'Filler', level: 'ppl', starts_at: null, ends_at: null }))
    const result = await fetchPplDialog(fakeClient({ ...data, tournaments: [...filler, ...data.tournaments] }), 'a', 'ppl', 'a25')
    expect(result.ties.map(t => t.tie.id)).toEqual(['new', 'old'])
  })
  it('propagates read errors rather than displaying an empty result', async () => {
    await expect(fetchPplDialog(fakeClient(data,'team_memberships'),'a','ppl','a25')).rejects.toThrow('failed')
  })
})
