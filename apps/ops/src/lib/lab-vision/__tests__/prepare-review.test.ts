import {describe,it,expect,vi} from 'vitest'
vi.mock('@/lib/db',()=>({pgPool:()=>({})}))
import {PGlite} from '@electric-sql/pglite'
import {anchorAlignment,movementReview,prepareReview,reviewUpload} from '../prepare-review'
const rallyId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',matchId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const source={matchId,players:[{id:'one',name:'Player'}],originalDocument:{setup:{firstServer:0},rallies:[{id:rallyId,start:{time:11813},touches:[{player:0,snapshot:{time:11815}}]}]}}
const setup:any={duration:3500,calibrationTime:60,offset:11762,scoutingAnchor:{rallyId,sourceTime:11813,videoTime:51}}
describe('review preparation',()=>{
 it('uses the point anchor independently of calibration time',()=>{expect(anchorAlignment(setup,source)?.offsetSeconds).toBe(11762);expect(anchorAlignment({...setup,calibrationTime:120},source)).toEqual(anchorAlignment(setup,source))})
 it('does not invent alignment for legacy setups',()=>expect(anchorAlignment({} as any,source)).toBeNull())
 it('rejects stale scouting and mismatched offsets',()=>{expect(()=>anchorAlignment({...setup,offset:0},source)).toThrow();expect(()=>anchorAlignment(setup,{originalDocument:{rallies:[]}})).toThrow()})
 it('supports negative offsets for pre-roll',()=>expect(anchorAlignment({...setup,offset:-51,scoutingAnchor:{rallyId,sourceTime:0,videoTime:51}},{originalDocument:{rallies:[{id:rallyId,start:{time:0}}]}})?.offsetSeconds).toBe(-51))
 it('retains gaps and inference as review information',()=>{const r=movementReview({start:10,end:110,players:[{key:'p0'}],performance:{p0:{observed_s:60,inferred_s:4,distance_m:80}}});expect(r.players[0].observedShare).toBe(.6);expect(r.players[0].inferredSeconds).toBe(4);expect(r.identity).toBe('requires_human_review')})
 it('prepares scout proposals without changing human annotations',async()=>{
  const query=vi.fn(async(sql:string)=>({rows:sql.includes('select match_id')?[{match_id:matchId,match_kind:'canonical'}]:sql.includes('select document')?[{document:source.originalDocument,players:source.players}]:[]}));
  const r=await prepareReview({id:'job',video_id:'video',owner_user_id:'owner',setup},null,{query});expect(r.status).toBe('ready');expect(r.proposalCount).toBe(2);
  const writes=query.mock.calls.map(c=>c[0]).filter(s=>s.startsWith('insert'));expect(writes).toHaveLength(2);expect(writes.every(s=>s.includes('do nothing'))).toBe(true);expect(writes.some(s=>s.includes('into lab_vision_annotations('))).toBe(false)
 })
})

it('links later points on the same upload without freezing a partial scout',async()=>{
 const document={...source.originalDocument,setup:{processedVideoId:matchId}}
 const query=vi.fn(async(sql:string)=>({rows:sql.includes('select match_id')?[{match_id:matchId,match_kind:'canonical'}]:[{document,players:source.players}]}))
 const job={id:'overnight',video_id:matchId,setup:{duration:15000}}
 const prepared=await prepareReview(job,null,{query})
 expect(prepared).toMatchObject({status:'ready',points:1,proposalCount:2})
 expect(query.mock.calls.every(([sql])=>sql.startsWith('select'))).toBe(true)
 expect((await prepareReview({...job,video_id:rallyId},null,{query})).status).toBe('alignment_required')
})

it('resolves the scouted recording after a replacement upload, while respecting an explicit video choice',async()=>{
 const db=new PGlite(),second=crypto.randomUUID()
 try{
  await db.exec(`create table match_video_uploads(id uuid,match_id uuid,match_kind text,status text,calibration_setup jsonb,completed_at int);
   create table operator_video_scouting_sessions(match_id uuid,document jsonb,revision int default 1);`)
  await db.query("insert into match_video_uploads values ($1,$3,'canonical','ready',null,1),($2,$3,'canonical','ready',null,2)",[rallyId,second,matchId])
  expect((await reviewUpload(matchId,'canonical',null,db)).id).toBe(second)
  await db.query('insert into operator_video_scouting_sessions values ($1,$2)',[matchId,{setup:{processedVideoId:rallyId}}])
  expect(await reviewUpload(matchId,'canonical',null,db)).toMatchObject({id:rallyId,source_clock:true,scout_revision:1})
  expect(await reviewUpload(matchId,'canonical',second,db)).toMatchObject({id:second,source_clock:false})
  expect(await reviewUpload(second,'canonical',rallyId,db)).toBeUndefined()
 }finally{await db.close()}
})
