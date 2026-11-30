import {it,expect,vi} from 'vitest'
vi.mock('server-only',()=>({}))
const {query}=vi.hoisted(()=>({query:vi.fn()}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query})}))
vi.mock('@/lib/match-video-storage',()=>({videoStorageReady:()=>false,videoStorage:vi.fn()}))
vi.mock('../../granted-report-context',()=>({grantedReportContext:async()=>({meta:{duration:null,round:null,category:null,tournament:'Major',scheduled_at:'2026-11-01'},avatars:{},pbp:[]})}))
import {providerMatch} from '../provider-match'
import {reportView} from '../../report-view'
import {savedReport} from '../../saved-report'
import {freshDoc} from '../../model'
import type {ProviderScope} from '../provider-scope'
const scope={year:'2026',players:[{id:'p0',matches:['m']}]} as ProviderScope
it('preserves the admin per-set report and coverage for an exactly granted match',async()=>{
 const row={source:'admin' as const,players:Array.from({length:4},(_,i)=>({id:'p'+i,name:'Player '+i})),revision:1,updated_at:'2026-11-01',document:{...freshDoc(),events:[{id:'one',at:'2026-11-01T12:00:00Z',kind:'point',player:0,outcome:'winner',smash:false},{id:'two',at:'2026-11-01T12:01:00Z',kind:'point',player:1,outcome:'unforced',smash:false}]}}
 query.mockImplementation(async(sql:string)=>({rows:sql.includes('from matches m')?[{id:'m',date:'2026-11-01',tournament:'Major',round:null}]:sql.includes('operator_video_scouting_sessions')?[row]:[]}))
 const response=await providerMatch(scope,'p0','m');const report=(response as any).report
 const expected=reportView(savedReport(row,'admin'),{meta:{duration:null,round:null,category:null,tournament:'Major',scheduled_at:'2026-11-01'},avatars:{},pbp:[]})
 expect(report.scopes).toEqual(expected.scopes)
 expect(report.partial).toBe(expected.partial)
 expect(report.scoreOnlyPoints).toBe(expected.scoreOnlyPoints)
 expect(report.hasScoreAdjustments).toBe(expected.hasScoreAdjustments)
 expect(report.pbpCount).toBe(0)
 expect(report.players).toHaveLength(4)
 expect(report.scopes.all.points).toHaveLength(2)
 expect(report).not.toHaveProperty('original')
 expect(report).not.toHaveProperty('document')
})
it('denies ungranted full reports and analysis before any database read',async()=>{
 query.mockClear()
 await expect(providerMatch(scope,'p1','m')).rejects.toThrow('Match access denied')
 await expect(providerMatch(scope,'p0','other','manifest.json')).rejects.toThrow('Match access denied')
 expect(query).not.toHaveBeenCalled()
})
