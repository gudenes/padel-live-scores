import {describe,it,expect,vi} from 'vitest'
vi.mock('server-only',()=>({}))
const {query}=vi.hoisted(()=>({query:vi.fn()}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query})}))
import {rosterMatches} from '../roster-matches'
import type {ProviderScope} from '../provider-scope'
describe('automatic roster reports',()=>{
 it('only assigns each match to its actual roster participant',async()=>{
  query.mockResolvedValue({rows:[{id:'match-a',players:['a','opponent']},{id:'match-b',players:['b','opponent']}]})
  const scope={players:[{id:'a',matches:[]},{id:'b',matches:[]}]} as unknown as ProviderScope
  expect(await rosterMatches(scope)).toEqual([{id:'a',matches:['match-a']},{id:'b',matches:['match-b']}])
  expect(query.mock.calls.at(-1)?.[1]).toEqual([['a','b']])
 })
 it('rejects over-limit results instead of silently truncating access',async()=>{
  query.mockResolvedValue({rows:Array.from({length:501},(_,i)=>({id:String(i),players:['a']}))})
  await expect(rosterMatches({players:[{id:'a',matches:[]}]} as unknown as ProviderScope)).rejects.toThrow('pilot limit')
 })
})
