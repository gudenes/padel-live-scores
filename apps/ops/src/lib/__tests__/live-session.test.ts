import {beforeEach,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({user:{id:'scouter',isScouter:true} as any,row:null as any}))
vi.mock('@/lib/scouting/report-context',()=>({reportContext:async()=>({players:[]})}))
vi.mock('@/lib/auth',()=>({auth:async()=>({user:mocks.user})}))
vi.mock('@/lib/video-scouting-api',()=>({canonicalRoster:async()=>['A','B','C','D'].map((name,i)=>({id:String(i),name}))}))
vi.mock('@/lib/scouting/live-local-store',async original=>{const actual=await original<any>();return {...actual,localLiveStore:()=>({read:async()=>mocks.row,update:async(_id:string,fn:any)=>{mocks.row=await fn(mocks.row);return mocks.row}})}})
import {GET,POST} from '../../app/api/internal/scouting/[id]/live-session/route'
import {savedReport} from '../scouting/saved-report'
const id='072e0102-aff6-4a29-98b1-99740ae29032',url=`http://localhost:8819/api/internal/scouting/${id}/live-session`,ctx={params:Promise.resolve({id})}
function document(){const snapshot=(time:number)=>({tabId:0,documentId:'session',videoId:'qiwOmZnjyLw',mediaId:'youtube:qiwOmZnjyLw',seekEpoch:0,time,at:new Date(time*1000).toISOString(),paused:false,ended:false,seeking:false,readyState:4});return {version:1,label:'Test',captureMode:'video',setup:{names:['A','B','C','D'],firstServer:0,otherServer:2,rule:'star-point',videoSourceUrl:'https://www.youtube.com/watch?v=qiwOmZnjyLw'},rallies:[{id:'rally',start:snapshot(10),end:snapshot(20),point:{player:1,outcome:'winner'}}],cancelled:[],pending:null}}
const post=(body:any,origin='http://localhost:8819')=>POST(new Request(url,{method:'POST',headers:{origin},body:JSON.stringify(body)}),ctx)
beforeEach(()=>{vi.stubEnv('SCOUT_LIVE_EXPERIMENT','1');mocks.user={id:'scouter',isScouter:true};mocks.row=null})
it('saves, acknowledges retries, finishes, and feeds the existing report',async()=>{const body={revision:0,writeId:crypto.randomUUID(),document:document(),completed:false};expect((await post(body)).status).toBe(200);expect((await post(body)).status).toBe(200);expect(mocks.row.revision).toBe(1);expect((await post({...body,writeId:crypto.randomUUID(),revision:1,completed:true})).status).toBe(200);const response=await (await GET(new Request(url),ctx)).json();expect(response.session.completed).toBe(true);const report=savedReport(response.session,'video');expect(report.model.tracking.timeline).toHaveLength(1);expect(response.session.score.currentGame).toEqual({a:15,b:0});expect(response.session.document.rallies[0].videoSeconds).toBe(10)})
it('rejects stale revisions, viewers, wrong origins, and production URLs',async()=>{const body={revision:0,writeId:crypto.randomUUID(),document:document(),completed:false};await post(body);expect((await post({...body,writeId:crypto.randomUUID()})).status).toBe(409);expect((await post(body,'https://evil.example')).status).toBe(403);mocks.user={id:'v',isViewer:true};expect((await post(body)).status).toBe(403);expect((await GET(new Request(url.replace('http://localhost:8819','https://admin.padelnachos.com')),ctx)).status).toBe(404)})
it('rejects finishing with an open rally and saving another scouter’s session',async()=>{const doc=document();const open={...doc,rallies:[],pending:{id:'pending',start:doc.rallies[0].start}};expect((await post({revision:0,writeId:crypto.randomUUID(),document:open,completed:true})).status).toBe(400);await post({revision:0,writeId:crypto.randomUUID(),document:doc,completed:false});mocks.user={id:'different',isScouter:true};expect((await post({revision:1,writeId:crypto.randomUUID(),document:doc,completed:true})).status).toBe(403)})

it('retains the upload and file seconds across saving and rejects a different recording',async()=>{
 const doc=document(),upload=crypto.randomUUID()
 Object.assign(doc.setup,{processedVideoId:upload,videoSourceUrl:''})
 for(const snapshot of [doc.rallies[0].start,doc.rallies[0].end]){
  Object.assign(snapshot,{videoId:upload,mediaId:'upload:'+upload})
 }
 const body={revision:0,writeId:crypto.randomUUID(),document:doc,completed:true}
 expect((await post(body)).status).toBe(200)
 const saved=(await (await GET(new Request(url),ctx)).json()).session.document
 expect(saved.setup.processedVideoId).toBe(upload)
 expect(saved.rallies[0]).toMatchObject({start:{time:10},end:{time:20}})
 Object.assign(doc.setup,{processedVideoId:crypto.randomUUID()})
 expect((await post({...body,revision:1,writeId:crypto.randomUUID()})).status).toBe(400)
})
