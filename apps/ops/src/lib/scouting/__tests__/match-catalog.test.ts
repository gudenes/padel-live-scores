import {describe,it,expect,vi} from 'vitest'
import {catalogFilters,catalogUrl,loadMatchCatalog,MATCH_PAGE_SIZE} from '../match-catalog'
const row=(n:number,scouted=false)=>({match_id:String(n),kind:'match',has_scouting:scouted,players:[{id:'a',name:'Catalog A',avatar_url:'photo-a',country:'AR',ranking:3}]})
describe('paginated match catalog',()=>{
 it('defaults to all matches and bounds malformed filter/page input',()=>{
  expect(catalogFilters({})).toEqual({category:'',events:'',assistant:'',tournamentQuery:'',playerName:'',outcome:'',from:'',to:'',round:'',tournament:'',tournamentLabel:'',watchlist:'',watched:'',mine:'',player:'',league:'',q:'',status:'',kind:'',scouting:'',scoutSource:'',ultra:'',scouter:'',date:'',page:1})
  expect(catalogFilters({page:'-7',status:'injected',kind:['private'],scouting:'bogus',date:'anything'})).toMatchObject({page:1,status:'',kind:'',scouting:'',date:''})
  expect(catalogFilters({page:'99999999'}).page).toBe(100000)
 })
 it('preserves filters across pages and resets page when switching scouting filter',()=>{
  const filters=catalogFilters({q:'Tapia & Coello',scouting:'scouted',status:'finished',page:'3'})
  const url=new URL(catalogUrl(filters,{page:4}),'https://admin.example')
  expect(url.searchParams.get('q')).toBe('Tapia & Coello');expect(url.searchParams.get('scouting')).toBe('scouted');expect(url.searchParams.get('page')).toBe('4')
  expect(catalogUrl(filters,{scouting:'unscouted',page:1})).not.toContain('page=')
 })
 it('fetches one page plus a sentinel, orders by match date, and never loads unscouted documents',async()=>{
  const query=vi.fn().mockResolvedValueOnce({rows:Array.from({length:25},(_,i)=>row(i))})
  const result=await loadMatchCatalog({query} as any,catalogFilters({page:'2'}))
  expect(result.rows).toHaveLength(MATCH_PAGE_SIZE);expect(result.hasNext).toBe(true);expect(query).toHaveBeenCalledTimes(1)
  expect(query.mock.calls[0][0]).toContain('sort_date desc nulls last,match_id desc,kind')
  expect(query.mock.calls[0][1].slice(6,8)).toEqual([25,24])
  expect(query.mock.calls[0][0]).not.toContain('document')
 })
 it('hydrates only visible saved sessions, keeping saved roster order and DB avatars',async()=>{
  const rows=Array.from({length:25},(_,i)=>row(i,i===0||i===24))
  const query=vi.fn().mockResolvedValueOnce({rows}).mockResolvedValueOnce({rows:[{match_id:'0',kind:'match',source:'video',players:[{id:'b',name:'Saved B'},{id:'a',name:'Saved A'}],document:{rallies:[]}}]})
  const result=await loadMatchCatalog({query} as any,catalogFilters({scouting:'scouted'}))
  expect(query.mock.calls[1][1]).toEqual([['0']]);expect(result.rows[0].players[0].name).toBe('Saved B');expect(result.rows[0].avatars).toEqual({a:'photo-a'})
  expect(result.rows[0].players[1]).toMatchObject({name:'Saved A',country:'AR',ranking:3});expect(result.rows[0].document).toEqual({rallies:[]})
  expect(query.mock.calls[0][1][3]).toBe('scouted')
 })
 it('handles the last or empty page without a next-page link',async()=>{
  for(const rows of [[],[row(1)]]){const result=await loadMatchCatalog({query:vi.fn().mockResolvedValue({rows})} as any,catalogFilters({}));expect(result.hasNext).toBe(false)}
 })
})

it('keeps circuit and tier filters in URLs and parameterizes the catalogue query',async()=>{
 const query=vi.fn().mockResolvedValue({rows:[]})
 for(const league of ['premier','fip','p2','fip_gold']){
  const filters=catalogFilters({league})
  expect(catalogUrl(filters)).toContain(`league=${league}`)
  await loadMatchCatalog({query} as any,filters)
  expect(query.mock.calls.at(-1)?.[1][8]).toBe(league)
 }
 expect(catalogFilters({league:'bogus'}).league).toBe('')
})


it('combines pending and my scouts using the authenticated identity',async()=>{
 const query=vi.fn().mockResolvedValue({rows:[]}),id='11111111-1111-4111-8111-111111111111'
 const filters=catalogFilters({mine:'1',scouting:'pending',page:'2'})
 await loadMatchCatalog({query} as any,filters,{id,email:'me@example.com'})
 expect(query.mock.calls[0][1].slice(9,12)).toEqual(['1',id,'me@example.com'])
 expect(query.mock.calls[0][0]).toContain("coalesce(s.scout_phase,'')<>'finished'")
 expect(catalogUrl(filters,{page:3})).toContain('mine=1')
 expect(catalogFilters({mine:'other-user'}).mine).toBe('')
})
it('limits a specific player to ten matches before loading scouting documents',async()=>{
 const query=vi.fn().mockResolvedValue({rows:Array.from({length:11},(_,i)=>row(i))}),player='11111111-1111-4111-8111-111111111111'
 const result=await loadMatchCatalog({query} as any,catalogFilters({player,page:'5'}))
 expect(result.rows).toHaveLength(10);expect(result.hasNext).toBe(false)
 expect(query.mock.calls[0][1].slice(6,8)).toEqual([11,0])
 expect(query.mock.calls[0][1][12]).toBe(player)
 expect(query.mock.calls[0][0]).toContain("when match_status='live' then 0 when match_status='scheduled' then 1 else 2")
 expect(catalogFilters({player:'invalid'}).player).toBe('')
})

it('filters all watched players server-side, including an empty watchlist',async()=>{
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
 const query=vi.fn().mockResolvedValue({rows:[]})
 const filters=catalogFilters({watchlist:'1',watched:[a,b,a,'invalid'].join(','),scouting:'pending',mine:'1'})
 expect(filters.watched).toBe([a,b].join(','))
 await loadMatchCatalog({query} as any,filters)
 expect(query.mock.calls[0][1].slice(13,15)).toEqual(['1',[a,b]])
 expect(query.mock.calls[0][0]).toContain('c.player_ids && $15::uuid[]')
 const url=new URL(catalogUrl(filters,{page:2}),'https://admin.example')
 expect(url.searchParams.get('watched')).toBe([a,b].join(','))
 expect(url.searchParams.get('mine')).toBe('1')
 await loadMatchCatalog({query} as any,catalogFilters({watchlist:'1'}))
 expect(query.mock.calls[1][1].slice(13,15)).toEqual(['1',[]])
 expect(catalogFilters({watched:a}).watched).toBe('')
})

it('caps the combined watchlist at ten matches and ignores stale page numbers',async()=>{
 const query=vi.fn().mockResolvedValue({rows:Array.from({length:25},(_,i)=>row(i))})
 const result=await loadMatchCatalog({query} as any,catalogFilters({watchlist:'1',watched:'11111111-1111-4111-8111-111111111111',page:'4'}))
 expect(result.rows).toHaveLength(10)
 expect(result.hasNext).toBe(false)
 expect(query.mock.calls[0][1].slice(6,8)).toEqual([11,0])
 expect(query.mock.calls[0][0]).toContain("case when ($13::uuid is not null or $14='1') then case when match_status='live'")
})

it('filters an exact tournament across pages rather than name or player search',async()=>{
 const id='11111111-1111-4111-8111-111111111111',query=vi.fn().mockResolvedValue({rows:[]})
 const filters=catalogFilters({tournament:id,page:'2'})
 await loadMatchCatalog({query} as any,filters)
 expect(query.mock.calls[0][1].slice(15,17)).toEqual([id,''])
 expect(query.mock.calls[0][0]).toContain('c.tournament_id=$16::uuid')
 expect(new URL(catalogUrl(filters,{page:3}),'https://local.test').searchParams.get('tournament')).toBe(id)
 expect(catalogFilters({tournament:'invalid'}).tournament).toBe('')
})
it('uses exact parameterized labels for manual tournaments',async()=>{
 const query=vi.fn().mockResolvedValue({rows:[]}),label="FCP · Club Júnior 1917"
 await loadMatchCatalog({query} as any,catalogFilters({tournamentLabel:label}))
 expect(query.mock.calls[0][1].slice(15,17)).toEqual([null,label])
 expect(query.mock.calls[0][0]).toContain("c.kind='private' and c.tournament_name=$17")
})

it('preserves an explicit all-circuits choice when clearing the Premier default',()=>{
 const url=new URL(catalogUrl(catalogFilters({league:'premier'}),{league:''}),'https://admin.example')
 expect(url.searchParams.has('league')).toBe(true)
 expect(url.searchParams.get('league')).toBe('')
})

it('preserves All dates when clearing the default day',()=>{
 const url=new URL(catalogUrl(catalogFilters({date:'2026-10-28',league:'premier'}),{date:''}),'https://admin.example')
 expect(url.searchParams.has('date')).toBe(true)
 expect(url.searchParams.get('date')).toBe('')
 expect(url.searchParams.get('league')).toBe('premier')
})

it('uses saved scores for compact cards and calendar boundaries for Madrid dates',async()=>{
 const query=vi.fn().mockResolvedValueOnce({rows:[row(1,true)]}).mockResolvedValueOnce({rows:[
  {match_id:'1',kind:'match',source:'video',players:[],document:null,phase:'finished',saved_sets:[{a:6,b:2}]}
 ]})
 const data=await loadMatchCatalog({query} as any,catalogFilters({date:'2026-03-29'}))
 expect(data.rows[0].cardSummary).toEqual({completed:true,failed:false,sets:[{a:6,b:2}]})
 expect(query.mock.calls[0][0]).toContain("::date+1)::timestamp at time zone 'Europe/Madrid'")
 expect(catalogFilters({date:'2026-02-31'}).date).toBe('')
})

it('round-trips gender and distinct tournaments, discards unrecognised values and paginates player results in Matches',async()=>{
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
 const filters=catalogFilters({category:'women',events:[a,'invalid',a,b].join(','),player:a,page:'2'})
 expect(filters.events).toBe(a+','+b)
 expect(catalogFilters({category:'invalid',events:'n/a'})).toMatchObject({category:'',events:''})
 const url=new URL(catalogUrl(filters),'https://local.test')
 expect(catalogFilters(Object.fromEntries(url.searchParams))).toEqual(filters)
 const query=vi.fn().mockResolvedValue({rows:Array.from({length:25},(_,i)=>({...row(i),match_count:255}))})
 const result=await loadMatchCatalog({query} as any,filters,{},true)
 expect(result.total).toBe(255)
 expect(result.rows).toHaveLength(24)
 expect(query.mock.calls[0][1].slice(22)).toEqual(['women',[a,b],null,false])
 expect(query.mock.calls[0][1].slice(6,8)).toEqual([25,24])
 expect(result.hasNext).toBe(true)
})

describe('LabVision Ultra version', () => {
 const documentId = '227f76d1-ecc2-4c63-b40b-8cfca89d2f81'
 const videoId = 'e1551e02-b11c-4793-8527-b3e5e49a6116'
 const original = {
  captureMode: 'video', label: 'LabVision Ultra 1.4 / ' + documentId,
  setup: { processedVideoId: videoId }, rallies: [{ start: { videoId, documentId } }],
 }
 const saved = { match_id: '0', source: 'video', revision: 1, original, kind: 'match',
  players: [], phase: 'finished', saved_sets: [], document: null }

 it('keeps only supported versions and discards incompatible filters', () => {
  for (const ultra of ['1.2', '1.3', '1.4']) {
   const url = new URL(catalogUrl(catalogFilters({ ultra }), { page: 2 }), 'https://local.test')
   expect(url.searchParams.get('ultra')).toBe(ultra)
  }
  for (const params of [{ ultra: '1.5' }, { ultra: ['1.4'] }, { scouting: 'pending' },
    { scouting: 'unscouted' }, { kind: 'private' }]) {
   expect(catalogFilters({ ultra: '1.2', ...params }).ultra).toBe('')
  }
 })

 it('verifies candidate IDs before pagination and never exposes identity metadata on cards', async () => {
  const query = vi.fn()
   .mockResolvedValueOnce({ rows: [saved, { ...saved, match_id: '1', original: { ...original, rallies: [] } }] })
   .mockResolvedValueOnce({ rows: [{ ...row(0, true), match_count: 1 }] })
   .mockResolvedValueOnce({ rows: [saved] })
  const data = await loadMatchCatalog({ query } as any, catalogFilters({ ultra: '1.4', category: 'men' }))
  expect(query.mock.calls[0][1]).toEqual(['LabVision Ultra 1.4 / %'])
  expect(query.mock.calls[1][1].slice(22)).toEqual(['men', null, ['0'], false])
  expect(data.rows[0].ultraVersion).toBe('1.4')
  expect(data.rows[0]).not.toHaveProperty('original')
  expect(data.total).toBe(1)
 })

 it('uses an empty ID list when no version matches and does not fall back to all matches', async () => {
  const query = vi.fn().mockResolvedValue({ rows: [] })
  const result = await loadMatchCatalog({ query } as any, catalogFilters({ ultra: '1.3' }))
  expect(query.mock.calls[1][1][24]).toEqual([])
  expect(result.total).toBe(0)
 })

 it('keeps ordinary browsing page-scoped and leaves unverified and unfinished reports unlabelled', async () => {
  const query = vi.fn()
   .mockResolvedValueOnce({ rows: [row(0, true), row(1, true), row(2, true)] })
   .mockResolvedValueOnce({ rows: [saved, { ...saved, match_id: '1', revision: 2 },
    { ...saved, match_id: '2', phase: 'playing' }] })
  const data = await loadMatchCatalog({ query } as any, catalogFilters({}))
  expect(query).toHaveBeenCalledTimes(2)
  expect(data.rows.map(r => r.ultraVersion)).toEqual(['1.4', undefined, undefined])
 })
})

describe('scouting source', () => {
 it.each(['manual', 'ultra'])('filters %s across the full scouted cohort before pagination', async scoutSource => {
  const query = vi.fn().mockResolvedValueOnce({ rows: [{ match_id: 'imported' }] }).mockResolvedValueOnce({ rows: [] })
  const filters = catalogFilters({ scoutSource, page: '2' })
  expect(filters.scouting).toBe('scouted')
  const link = new URL(catalogUrl(filters, { page: 3 }), 'https://local.test')
  expect(link.searchParams.get('scoutSource')).toBe(scoutSource)
  await loadMatchCatalog({ query } as any, filters)
  expect(query.mock.calls[0][0]).toContain("ilike 'LabVision Ultra %'")
  expect(query.mock.calls[1][1].slice(24)).toEqual([['imported'], scoutSource === 'manual'])
  expect(query.mock.calls[1][1][3]).toBe('scouted')
  expect(query.mock.calls[1][1][7]).toBe(24)
 })

 it('keeps source and version compatible with each other and the scouting status', () => {
  expect(catalogFilters({ ultra: '1.4' }).scoutSource).toBe('ultra')
  expect(catalogFilters({ scoutSource: 'manual', ultra: '1.4' }).ultra).toBe('')
  expect(catalogFilters({ scoutSource: 'other' }).scoutSource).toBe('')
  expect(catalogFilters({ scouting: 'unscouted', scoutSource: 'manual' }).scoutSource).toBe('')
  expect(catalogFilters({ kind: 'private', scoutSource: 'manual' }).scoutSource).toBe('manual')
  expect(catalogFilters({ kind: 'private', scoutSource: 'ultra' }).scoutSource).toBe('')
 })
})
