import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest'
import {createHash} from 'node:crypto'
import {taxonomyVersion} from '../shot-taxonomy'
import {trainingAnnotationsQuery} from '../dataset-metadata-query'
const mocks=vi.hoisted(()=>({auth:vi.fn(),query:vi.fn(),origin:vi.fn(),body:vi.fn(),tx:vi.fn(),release:vi.fn()}))
vi.mock('@/lib/auth',()=>({auth:mocks.auth}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query:mocks.query,connect:async()=>({query:mocks.tx,release:mocks.release})})}))
vi.mock('@/lib/admin-request-origin',()=>({hasAdminRequestOrigin:mocks.origin}))
vi.mock('@/lib/lab-vision-jobs',()=>({jobBody:mocks.body}))
import {GET,POST} from '../../../app/api/internal/lab-vision/training/route'
const sample={id:'a',kind:'Shot contact',shot:'Smash',status:'verified',confirmed:true,timingVerified:true,player:'Player',time:10,start:9,end:11,box:{x:.1,y:.1,width:.2,height:.4}}
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('NODE_ENV','production');mocks.auth.mockResolvedValue({user:{id:'admin',isOperator:true}});mocks.origin.mockReturnValue(true);mocks.query.mockResolvedValue({rows:[]})})
afterEach(()=>{vi.useRealTimers()})
describe('Production training access and persistence',()=>{
 it('denies non-admin reads and writes without database access',async()=>{mocks.auth.mockResolvedValue({user:{id:'viewer',isOperator:false}});expect((await GET()).status).toBe(403);expect((await POST(new Request('https://admin.padelnachos.com'))).status).toBe(403);expect(mocks.query).not.toHaveBeenCalled()})
 it('rejects cross-origin writes',async()=>{mocks.origin.mockReturnValue(false);expect((await POST(new Request('https://other.example'))).status).toBe(403);expect(mocks.query).not.toHaveBeenCalled()})
 it('reads current annotations and durable artifacts in production',async()=>{mocks.query.mockResolvedValueOnce({rows:[{payload:sample,match_id:'m',duration_seconds:60}]}).mockResolvedValueOnce({rows:[{payload:{id:'snapshot',createdAt:'2026-11-13'}}]});const r=await GET();expect(r.status).toBe(200);const d=await r.json();expect(d.annotations[0].id).toBe('a');expect(d.artifacts[0].id).toBe('snapshot');expect(d.runnerConnected).toBe(false)})
 it('writes only a new artifact and preserves source annotations',async()=>{mocks.body.mockResolvedValue({action:'snapshot',name:'Dataset',split:{m:'train'}});mocks.query.mockResolvedValueOnce({rows:[{payload:sample,match_id:'m',duration_seconds:60}]}).mockResolvedValueOnce({rows:[]});const r=await POST(new Request('https://admin.padelnachos.com'));expect(r.status).toBe(200);const d=await r.json();expect(d.samples[0].time).toBe(10);expect(d.samples[0].box).toEqual(sample.box);expect(d.canTrain).toBe(false);expect(mocks.query.mock.calls[1][0]).toContain('insert into lab_vision_training_artifacts');expect(mocks.query.mock.calls.some(([q])=>/update |delete /i.test(q))).toBe(false)})
})


describe('Preparing the selected local dataset',()=>{
 const snapshot={id:'new-snapshot',kind:'snapshot',createdBy:'admin',canTrain:true,sha256:'new-hash',samples:[{matchId:'a'},{matchId:'b'},{matchId:'c'}],split:{a:'train',b:'validation',c:'test'}}
 it('creates an unapproved preparation request for the selected snapshot',async()=>{mocks.body.mockResolvedValue({action:'prepare-local',snapshotId:snapshot.id});mocks.query.mockResolvedValue({rows:[{payload:snapshot}]});mocks.tx.mockResolvedValue({rows:[]});const r=await (await POST(new Request('https://admin.padelnachos.com'))).json();expect(r).toMatchObject({snapshotId:'new-snapshot',snapshotSha256:'new-hash',status:'preparing',execution:'local',budgetEUR:0});expect(r.approvedAt).toBeUndefined();expect(mocks.tx.mock.calls.some(([q])=>q.startsWith('insert'))).toBe(true)})
 it('blocks a collection without a test match before creating a plan',async()=>{mocks.body.mockResolvedValue({action:'prepare-local',snapshotId:snapshot.id});mocks.query.mockResolvedValue({rows:[{payload:{...snapshot,canTrain:false,split:{a:'train',b:'validation',c:'train'}}}]});expect((await POST(new Request('https://admin.padelnachos.com'))).status).toBe(400);expect(mocks.tx).not.toHaveBeenCalled()})
})

describe('Review collections and frozen dataset metadata',()=>{
 const row=(payload:Record<string,unknown>,matchId='m')=>({payload,match_id:matchId,duration_seconds:60,source_job_id:'job',video_id:'video',file_name:'match.mp4',match_category:'women',tournament_id:'tournament',tournament_name:'Recorded tournament',tournament_level:'p1'})
 const request=()=>new Request('https://admin.padelnachos.com/api/internal/lab-vision/training',{method:'POST'})
 const inserted=()=>mocks.query.mock.calls.filter(([sql])=>sql.startsWith('insert into lab_vision_training_artifacts'))

 it('creates a review-only collection with accepted nonstarter labels and missing-box cases while rejecting invalid clips',async()=>{
  const rows=[
   row({...sample,id:'chiquita',shot:'Chiquita',box:null}),
   row({...sample,id:'block',shot:'Block',status:'needs_review',quickDecision:'shot',classificationReviewed:true,confirmed:false,timingVerified:false}),
   row({...sample,id:'bandeja',shot:'Bandeja'}),
   row({...sample,id:'unknown',shot:'Unknown'}),
   row({...sample,id:'excluded',status:'excluded'}),
   row({...sample,id:'unreviewed',status:'needs_review',confirmed:false}),
   row({...sample,id:'bad-bounds',start:11,end:9}),
   row({...sample,id:'too-long',end:61}),
   row({...sample,id:'different-match'},'other'),
  ]
  mocks.body.mockResolvedValue({action:'review-snapshot',name:'Class and box review',matchIds:['m'],split:{m:'test'}})
  mocks.query.mockResolvedValueOnce({rows})
  const response=await POST(request()),saved=await response.json()
  expect(response.status).toBe(200)
  expect(saved).toMatchObject({purpose:'annotation-review',classMapping:'review-taxonomy-v1',taxonomyVersion,canTrain:false,split:{m:'review'}})
  expect(saved.samples.map((s:{id:string})=>s.id)).toEqual(['chiquita','block','bandeja','unknown'])
  expect(saved.samples.find((s:{id:string})=>s.id==='chiquita').box).toBeNull()
  expect(saved.samples.find((s:{id:string})=>s.id==='block').timingVerified).toBe(false)
  expect(mocks.query.mock.calls[0][0]).toBe(trainingAnnotationsQuery)
  expect(inserted()).toHaveLength(1)
  expect(mocks.query.mock.calls.some(([sql])=>/^(update|delete)/i.test(sql))).toBe(false)
 })

 it('keeps review-only labels out of the training snapshot eligibility path',async()=>{
  mocks.body.mockResolvedValue({action:'snapshot',name:'Training',split:{m:'train'}})
  mocks.query.mockResolvedValueOnce({rows:[row({...sample,id:'chiquita',shot:'Chiquita'}),row({...sample,id:'missing-box',box:null}),row({...sample,id:'smash'})]})
  const response=await POST(request()),saved=await response.json()
  expect(response.status).toBe(200)
  expect(saved.samples.map((s:{id:string})=>s.id)).toEqual(['smash'])
  expect(saved).toMatchObject({purpose:'shot-classification-at-verified-contacts',classMapping:'starter-eight-v3',split:{m:'train'},canTrain:false})
 })

 it('freezes server-derived metadata and attributed corrections without trusting metadata in annotation payloads',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-12-04T21:00:00Z'))
  const original={...sample,datasetMetadata:{gender:'men',level:'beginner',genderSource:'operator'}}
  const before=JSON.stringify(original)
  mocks.body.mockResolvedValue({action:'snapshot',name:'Corrected dataset',split:{m:'test'},metadataOverrides:{m:{gender:'women',level:'advanced',reason:'Verified club exhibition',by:'spoofed-user'}}})
  mocks.query.mockResolvedValueOnce({rows:[row(original)]})
  const response=await POST(request()),saved=await response.json()
  expect(response.status).toBe(200)
  expect(saved.samples[0].datasetMetadata).toMatchObject({version:'match-context-v1',gender:'women',genderSource:'match',level:'advanced',levelSource:'operator',tournamentId:'tournament',resolvedAt:'2026-12-04T21:00:00.000Z',override:{by:'admin',at:'2026-12-04T21:00:00.000Z',reason:'Verified club exhibition',previousGender:'women',previousLevel:'professional'}})
  expect(JSON.stringify(original)).toBe(before)
  expect(inserted()[0][1][3]).toMatchObject({id:saved.id,samples:saved.samples,sha256:saved.sha256})
  const checksum=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
  const digestInput={samples:saved.samples,split:saved.split,classMapping:saved.classMapping,taxonomyVersion:saved.taxonomyVersion}
  expect(saved.sha256).toBe(checksum(digestInput))
  expect(saved.sha256).not.toBe(checksum({...digestInput,classMapping:'starter-five-v1'}))
  expect(saved.sha256).not.toBe(checksum({...digestInput,taxonomyVersion:'different-rubric'}))
  expect(saved.sha256).not.toBe(checksum({...digestInput,samples:saved.samples.map((s:Record<string,any>)=>({...s,datasetMetadata:{...s.datasetMetadata,level:'professional'}}))}))
 })

 it('preserves historical snapshot metadata when current match context later changes',async()=>{
  const historical={id:'old',kind:'snapshot',createdAt:'2026-11-17',samples:[{id:'a',datasetMetadata:{gender:'women',level:'advanced'}}]}
  mocks.query.mockResolvedValueOnce({rows:[{...row(sample),match_category:'men',tournament_level:'p2'}]}).mockResolvedValueOnce({rows:[{payload:historical}]})
  const response=await GET(),body=await response.json()
  expect(response.status).toBe(200)
  expect(body.annotations[0].datasetMetadata).toMatchObject({gender:'men',level:'professional'})
  expect(body.artifacts[0].samples[0].datasetMetadata).toEqual({gender:'women',level:'advanced'})
  expect(inserted()).toHaveLength(0)
 })

 it.each([
  {outside:{gender:'women',level:'advanced',reason:'Not selected'}},
  {m:{gender:'inferred',level:'advanced',reason:'Invalid category'}},
  {m:{gender:'women',level:'elite',reason:'Invalid level'}},
  {m:{gender:'women',level:'advanced',reason:' '}},
  [],
 ])('rejects invalid or unselected metadata overrides before writing (%j)',async metadataOverrides=>{
  mocks.body.mockResolvedValue({action:'review-snapshot',name:'Review',matchIds:['m'],metadataOverrides})
  mocks.query.mockResolvedValueOnce({rows:[row(sample)]})
  expect((await POST(request())).status).toBe(400)
  expect(inserted()).toHaveLength(0)
 })

 it.each([undefined,[],[123]])('requires explicit valid match selection for a review collection (%j)',async matchIds=>{
  mocks.body.mockResolvedValue({action:'review-snapshot',name:'Review',matchIds})
  mocks.query.mockResolvedValueOnce({rows:[row(sample)]})
  expect((await POST(request())).status).toBe(400)
  expect(inserted()).toHaveLength(0)
 })

 it.each(['prepare-local','plan','evaluation'])('does not turn a review collection into training or classifier evaluation (%s)',async action=>{
  const review={id:'review',kind:'snapshot',createdBy:'admin',canTrain:false,purpose:'annotation-review',classMapping:'review-taxonomy-v1',split:{m:'review'},samples:[{...sample,matchId:'m'}]}
  mocks.body.mockResolvedValue({action,snapshotId:'review',modelVersion:'candidate',predictions:[{annotationId:'a',shot:'Smash',confidence:.9}],epochs:20,budget:5})
  mocks.query.mockResolvedValueOnce({rows:[{payload:review}]})
  expect((await POST(request())).status).toBe(400)
  expect(inserted()).toHaveLength(0)
  expect(mocks.tx).not.toHaveBeenCalled()
 })
})
