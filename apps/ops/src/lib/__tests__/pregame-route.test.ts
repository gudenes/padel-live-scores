import {beforeEach,expect,it,vi} from 'vitest'
const mocks=vi.hoisted(()=>({auth:vi.fn(),data:vi.fn()}))
vi.mock('@/lib/auth',()=>({auth:mocks.auth}))
vi.mock('@/lib/scouting/intelligence/data',()=>({intelligenceData:mocks.data}))
import {GET} from '@/app/api/internal/scouting/[id]/pregame/route'
const id='11111111-1111-4111-8111-111111111111'
const call=(suffix='')=>GET(new Request('http://localhost/api/internal/scouting/'+id+'/pregame'+suffix),{params:Promise.resolve({id})})
beforeEach(()=>{vi.clearAllMocks();mocks.auth.mockResolvedValue({user:{isOperator:true}})})
it('rejects anonymous requests before reading history',async()=>{mocks.auth.mockResolvedValue(null);expect((await call()).status).toBe(401);expect(mocks.data).not.toHaveBeenCalled()})
it('rejects malformed year filters',async()=>{expect((await call('?year=all')).status).toBe(400);expect(mocks.data).not.toHaveBeenCalled()})
it('never exposes a private match through the official endpoint',async()=>{mocks.data.mockResolvedValue({history:[{id,manual:true}]});expect((await call()).status).toBe(404)})
it('reports incomplete rosters without fabricating a comparison',async()=>{mocks.data.mockResolvedValue({history:[{id,manual:false,date:'2026-10-27',playerIds:['a',null,'c','d']}]});expect((await call()).status).toBe(422)})
it('returns a retryable error without leaking database details',async()=>{mocks.data.mockRejectedValue(new Error('db failed'));const spy=vi.spyOn(console,'error').mockImplementation(()=>{});const response=await call();expect(response.status).toBe(503);expect(await response.json()).toEqual({error:'Pre-game comparison could not be loaded. Please retry.'});spy.mockRestore()})

const snapshot = (date:string) => {
 const playerIds=['a','b','c','d']
 return {people:playerIds.map(id=>({id,name:id,category:'men'})),history:[{id,manual:false,playerIds,date}],matches:[]}
}
it('reuses a computed season only for the same snapshot and checks access on every request',async()=>{
 const source=snapshot('2020-03-10')
 mocks.data.mockResolvedValue(source)
 const first=await call()
 expect(first.status).toBe(200)
 expect(first.headers.get('X-Pregame-Cache')).toBe('miss')
 const again=await call('?year=2020')
 expect(again.headers.get('X-Pregame-Cache')).toBe('hit')
 expect(await again.json()).toEqual(await first.json())
 expect((await call('?year=2019')).headers.get('X-Pregame-Cache')).toBe('miss')
 mocks.data.mockResolvedValue(snapshot('2020-03-10'))
 expect((await call()).headers.get('X-Pregame-Cache')).toBe('miss')
 mocks.auth.mockResolvedValue(null)
 expect((await call()).status).toBe(401)
 expect(mocks.data).toHaveBeenCalledTimes(4)
})
it('refreshes future comparisons as time moves and freezes the cutoff at the start',async()=>{
 vi.useFakeTimers()
 try {
  const start='2027-01-03T11:00:00Z'
  mocks.data.mockResolvedValue(snapshot(start))
  vi.setSystemTime(Date.parse(start)-90000)
  expect((await call()).headers.get('X-Pregame-Cache')).toBe('miss')
  expect((await call()).headers.get('X-Pregame-Cache')).toBe('hit')
  vi.advanceTimersByTime(61000)
  const fresh=await call()
  expect(fresh.headers.get('X-Pregame-Cache')).toBe('miss')
  expect(fresh.headers.get('X-Pregame-Valid-Ms')).toBe('29000')
  vi.advanceTimersByTime(30000)
  expect((await (await call()).json()).cutoff).toBe(new Date(start).toISOString())
 } finally {vi.useRealTimers()}
})
