import { describe,it,expect } from 'vitest'
import { validateEditorialConfig,editorialBindingErrors,editorialParams,editorialCopy,type EditorialConfig } from '../../../../../shared/play-editorial'
import { previewEditorial } from '../play-editorial-service'
const ids=['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222']
const event='33333333-3333-3333-3333-333333333333'
const config:EditorialConfig={family:'round',category:'men',playerIds:ids,tournamentIds:[event],round:'SF',target:1,minimumStarts:1,startsAt:'',endsAt:'2026-10-04T23:59:59Z',locksAt:'',voidAfter:'2026-10-12T00:00:00Z',probability:null,probabilitySource:'',maxLoss:5000}
const now=new Date('2026-09-29T10:00:00Z')
function database(over:Record<string,unknown>={}) {
 const data:Record<string,unknown>={players:ids.map((id,i)=>({id,name:`Player ${i}`,category:'men'})),tournaments:[{id:event,name:'Rotterdam',level:'p2',starts_at:'2026-09-28',ends_at:'2026-10-04'}],market_seasons:{id:event,starts_at:'2026-09-01',ends_at:'2026-12-23'},market_templates:{enabled:true},matches:[{id:'44444444-4444-4444-4444-444444444444',tournament_id:event,status:'scheduled',scheduled_at:'2026-09-29T15:00:00Z',round_canonical:'R16',pair1_player1_id:ids[0],pair1_player2_id:ids[1],pair2_player1_id:'x',pair2_player2_id:'y'}],tournament_projections:[{pair_player_ids:ids,champion_prob:.5,semifinal_prob:.6,finalist_prob:.4,computed_at:'2026-09-29T09:00:00Z',model_version:'v1'}],...over}
 return {from:(table:string)=>{const chain:Record<string,unknown>={};for(const method of ['select','in','eq','contains','limit','maybeSingle','gte','lte'])chain[method]=()=>chain;chain.then=(resolve:(v:unknown)=>unknown)=>resolve({data:data[table]??[],error:null});return chain}} as never
}
describe('editorial authoring contract',()=>{
 it('rejects raw resolver injection and duplicate subjects',()=>{
  expect(()=>validateEditorialConfig({...config,resolverKey:'evil'})).toThrow('Unknown')
  expect(()=>validateEditorialConfig({...config,playerIds:[ids[0],ids[0]]})).toThrow('distinct')
 })
 it('normalises IDs and times before fingerprinting',()=>{
  const c=validateEditorialConfig({...config,playerIds:[...ids].reverse()});expect(c.playerIds).toEqual(ids);expect(c.voidAfter).toBe('2026-10-12T00:00:00.000Z')
 })
 it('requires priced sources and a future window for long-term publication',()=>{
  const c={...config,family:'ranking' as const,playerIds:[ids[0]],tournamentIds:[],startsAt:'2026-10-01T00:00:00Z',endsAt:'2026-11-30T23:59:59Z',locksAt:'2026-10-01T00:00:00Z',voidAfter:'2026-12-08T00:00:00Z'}
  expect(editorialBindingErrors(c,now)).toContain('Add a priced estimate and explain its source. No automatic long-term model is available.')
  expect(editorialBindingErrors({...c,probability:.3,probabilitySource:'Explicit editorial estimate: historical ranking trend.'},now)).toEqual([])
 })
 it('uses clear bilingual rules and derived resolver parameters',()=>{
  expect(editorialParams(config)).toMatchObject({player1Id:ids[0],round:'SF'})
  expect(editorialCopy(config,['A','B'],['Rotterdam']).rules.en).toContain('walkover')
  expect(editorialCopy(config,['A','B'],['Rotterdam']).question.es).toContain('semifinales')
 })
 it('writes question and rules in every app locale, so pt/it/fr players never read English',()=>{
  for (const family of ['champion','round','other_champion','titles','ranking'] as const) {
   const copy=editorialCopy({...config,family},['A','B'],['Rotterdam'])
   for (const l of ['en','es','pt','it','fr'] as const) {
    expect(copy.question[l],`${family} question ${l}`).toMatch(/\S/)
    expect(copy.rules[l],`${family} rules ${l}`).toMatch(/\S/)
   }
  }
  expect(editorialCopy(config,['A','B'],['Rotterdam']).question.pt).toContain('semifinais')
  expect(editorialCopy(config,['A','B'],['Rotterdam']).question.fr).toContain('demi-finales')
 })
})
describe('publication preview',()=>{
 it('prices a champion directly from the model and binds its next match',async()=>{
  const result=await previewEditorial(database(),{...config,family:'champion',probability:.95},now)
  expect(result.errors).toEqual([])
  expect(result.probability).toBe(.5)
  expect(result.templateKey).toBe('editorial.champion.v1')
  expect(result.resolverKey).toBe('tournament.pair_champion_v1')
  expect(result.question.en).toBe('Will Player 0 / Player 1 win Rotterdam?')
  expect(result.rules.en).toContain('all positions are refunded')
  expect(result.boundMatchId).toBeTruthy()
 })

 it('accepts Premier Finals and excludes other circuits from tournament previews', async () => {
  const tournament = {id:event, name:'Finals', starts_at:'2026-09-28', ends_at:'2026-10-04'}
  const preview = (level:string) => previewEditorial(database({tournaments:[{...tournament, level}]}), config, now)
  expect((await preview('finals')).errors).toEqual([])
  expect((await preview('fip_promises')).errors).toContain('Choose a verified Premier Padel event (P1, P2, Major, or Finals).')
 })

 it('binds the next match and current model instead of client supplied prices',async()=>{
  const p=await previewEditorial(database(),{...config,probability:.2},now)
  expect(p.errors).toEqual([]);expect(p.probability).toBe(.6);expect(p.locksAt).toBe('2026-09-29T15:00:00Z');expect(p.boundMatchId).toBeTruthy()
 })
 it('rejects stale projections and started matches',async()=>{
  const p=await previewEditorial(database({tournament_projections:[]}),config,now)
  expect(p.errors.join(' ')).toContain('projection')
  const r=await previewEditorial(database({matches:[]}),config,now)
  expect(r.errors.join(' ')).toContain('pre-draw closing deadline')
 })
 it('changes the fingerprint when the market price changes',async()=>{
  const a=await previewEditorial(database(),config,now)
  const b=await previewEditorial(database({tournament_projections:[{semifinal_prob:.7,computed_at:'2026-09-29T09:00:00Z',model_version:'v1'}]}),config,now)
  expect(a.fingerprint).not.toBe(b.fingerprint)
 })
 it('does not reopen an eliminated pair or permit the wrong draw',async()=>{
  const p=await previewEditorial(database({players:ids.map(id=>({id,name:'Player',category:'women'}))}),config,now)
  expect(p.errors.join(' ')).toContain('selected draw')
 })
})

describe('pre-draw publication',()=>{
 const deadline='2026-09-29T12:00:00Z'
 it('allows a projected draw pair without match rows using an explicit deadline',async()=>{
  const p=await previewEditorial(database({matches:[]}),{...config,locksAt:deadline},now)
  expect(p.errors).toEqual([]);expect(p.boundMatchId).toBeNull();expect(p.locksAt).toBe('2026-09-29T12:00:00.000Z')
  expect(p.evidence.closingPolicy).toMatchObject({mode:'draw_first_ball'})
 })
 it('allows an unscheduled match but rejects an expired deadline',async()=>{
  const m={id:'x',status:'scheduled',scheduled_at:null,round_canonical:'R16',pair1_player1_id:ids[0],pair1_player2_id:ids[1]}
  expect((await previewEditorial(database({matches:[m]}),{...config,locksAt:deadline},now)).errors).toEqual([])
  expect((await previewEditorial(database({matches:[m]}),{...config,locksAt:'2026-09-29T09:00:00Z'},now)).errors.join(' ')).toContain('future')
 })
 it('uses an earlier main-draw schedule even for another pair',async()=>{
  const m={id:'x',status:'scheduled',scheduled_at:'2026-09-29T11:00:00Z',round_canonical:'R16'}
  const p=await previewEditorial(database({matches:[m]}),{...config,locksAt:deadline},now)
  expect(p.errors).toEqual([]);expect(p.locksAt).toBe('2026-09-29T11:00:00.000Z')
 })
 it('blocks unbound publication after main-draw play starts',async()=>{
  const p=await previewEditorial(database({matches:[{id:'x',status:'live',round_canonical:'R16'}]}),{...config,locksAt:deadline},now)
  expect(p.errors.join(' ')).toContain('main draw has started')
 })
 it('never extends the operator deadline to a later match start',async()=>{
  const p=await previewEditorial(database(),{...config,locksAt:deadline},now)
  expect(p.errors).toEqual([]);expect(p.locksAt).toBe('2026-09-29T12:00:00.000Z');expect(p.boundMatchId).toBeTruthy()
 })
})


describe('unscheduled next-match publication',()=>{
 const next={id:'44444444-4444-4444-4444-444444444444',status:'scheduled',scheduled_at:null,round_canonical:'R32',pair1_player1_id:ids[0],pair1_player2_id:ids[1]}
 const deadline='2026-09-30T07:00:00Z'
 it('allows an explicit deadline after unrelated main-draw matches start',async()=>{
  const p=await previewEditorial(database({matches:[next,{id:'other',status:'live',round_canonical:'R64'}]}),{...config,locksAt:deadline},now)
  expect(p.errors).toEqual([])
  expect(p.boundMatchId).toBe(next.id)
  expect(p.locksAt).toBe('2026-09-30T07:00:00.000Z')
  expect(p.evidence.nextMatch).toEqual({id:next.id,startsAt:null})
 })
 it('still requires an explicit future deadline',async()=>{
  for(const locksAt of ['', '2026-09-29T09:00:00Z']) {
   const p=await previewEditorial(database({matches:[next]}),{...config,locksAt},now)
   expect(p.errors.join(' ')).toContain('Closing time must be in the future')
  }
 })
 it('does not override an overdue scheduled match',async()=>{
  const p=await previewEditorial(database({matches:[{...next,scheduled_at:'2026-09-29T09:00:00Z'}]}),{...config,locksAt:deadline},now)
  expect(p.errors.length).toBeGreaterThan(0)
 })
 it('does not allow publication while the selected pair is playing',async()=>{
  const p=await previewEditorial(database({matches:[{...next,status:'live'}]}),{...config,locksAt:deadline},now)
  expect(p.errors.join(' ')).toContain('currently playing')
 })
})
