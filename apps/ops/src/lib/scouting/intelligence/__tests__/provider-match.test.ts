import {it,expect,vi} from 'vitest'
vi.mock('server-only',()=>({}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query:vi.fn()})}))
vi.mock('@/lib/match-video-storage',()=>({videoStorageReady:()=>false,videoStorage:vi.fn()}))
import {requireMatchGrant,projectMatch} from '../provider-match'
import {freshDoc} from '../../model'
import type {ProviderScope} from '../provider-scope'
const scope={players:[{id:'player',matches:['match']},{id:'other',matches:[]}]} as ProviderScope
it('requires the exact player and match grant',()=>{
 expect(()=>requireMatchGrant(scope,'player','match')).not.toThrow()
 expect(()=>requireMatchGrant(scope,'other','match')).toThrow()
 expect(()=>requireMatchGrant(scope,'player','ungranted')).toThrow()
})
it('projects only assigned-player points with missing timestamps left null',()=>{
 const people=Array.from({length:4},(_,i)=>({id:'p'+i,name:'Player '+i,country:null,ranking:null,avatar_url:null,category:null}))
 const row={match_id:'m',source:'admin' as const,manual:false,date:'2026-11-01',tournament:'Major',round:null,players:people,revision:1,updated_at:'2026-11-01',document:{...freshDoc(),events:[{id:'1',at:'2026-11-01T12:00:00Z',kind:'point',player:0,outcome:'winner',smash:false},{id:'2',at:'2026-11-01T12:01:00Z',kind:'point',player:1,outcome:'winner',smash:false}]}}
 const result=projectMatch(row,'p0',0,100)
 expect(result.points).toHaveLength(1)
 expect(result.points[0]).toMatchObject({id:'1',start:null,end:null,outcome:'winner'})
 expect(result.scouting.points).toBe(2)
 expect(result.scouting.winners).toBe(50)
 expect(JSON.stringify(result)).not.toContain('document')
 expect(()=>projectMatch(row,'unassigned',0,100)).toThrow()
})

it('uses verified video alignment and rejects missing or out-of-range timing',()=>{
 const row={match_id:'m',source:'video' as const,manual:false,date:'2026-11-01',tournament:'Major',round:null,players:Array.from({length:4},(_,i)=>({id:'p'+i,name:'Player '+i,country:null,ranking:null,avatar_url:null,category:null})),revision:1,updated_at:'2026-11-01',document:{rallies:[{id:'r1',start:{time:120},end:{time:140},point:{player:0,outcome:'winner',shot:'volley'}}]}}
 expect(projectMatch(row,'p0',100,100).points[0]).toMatchObject({start:20,end:40})
 expect(projectMatch(row,'p0',null,100).points[0].start).toBeNull()
 expect(projectMatch(row,'p0',100,30).points[0].start).toBeNull()
 expect(projectMatch(row,'p0',150,100).points[0].start).toBeNull()
 expect(projectMatch(row,'p0',100,100,{version:1,offsetSeconds:90,method:'verified'}).points[0]).toMatchObject({start:30,end:50})
})
