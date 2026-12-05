import {beforeEach,expect,it,vi} from 'vitest'
import {NextRequest} from 'next/server'
const m=vi.hoisted(()=>({query:vi.fn(),send:vi.fn(),ready:vi.fn(),input:vi.fn(),published:vi.fn(),build:vi.fn(),reader:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query:m.query})}))
vi.mock('@/lib/match-video-storage',()=>({videoStorageReady:m.ready,videoStorage:()=>({Bucket:'private',client:{send:m.send}})}))
vi.mock('@/lib/lab-vision/prepare-shot-map',()=>({shotMapInput:m.input,trackingChunkReader:m.reader}))
vi.mock('@/lib/lab-vision/shot-map-publication',()=>({buildShotMap:m.build,currentPublishedShotMap:m.published,shotMapRevision:()=> 'revision'}))
import {GET,HEAD} from '../shared-report-data'
import {resolveShareMatchKind,sharedReportDataBase} from '../shared-report-access'
import {shareTokenHash} from '../share-token'
import {visitorCookie} from '../share-verification'
import {GET as shortRoute} from '@/app/s/[token]/data/[...resource]/route'
import {GET as longRoute} from '@/app/shared/report/[token]/data/[...resource]/route'

const token='a'.repeat(22),session='b'.repeat(43),match='11111111-1111-4111-8111-111111111111',video='22222222-2222-4222-8222-222222222222',job='33333333-3333-4333-8333-333333333333',foreign='44444444-4444-4444-8444-444444444444'
const share={match_id:match,snapshot:{matchKind:'canonical'},access_expires_at:'2030-01-01T00:00:00Z'}
const upload={id:video,object_key:'private/match.mp4',file_name:'match.mp4',byte_size:100,duration_seconds:60,broadcast_offset:15}
const manifest={version:1,chunks:2,movement:{chunks:2},partial:false}
const analysis={id:job,video_id:video,setup:{},updated_at:'2026-12-05T00:00:00Z',result:{viewer:{prefix:'private/analysis/',manifest}}}
const ctx=(path:string,t=token)=>({params:Promise.resolve({token:t,resource:path.split('/').filter(Boolean)})})
const request=(path:string,options:{token?:string;cookie?:string;range?:string;query?:string;method?:string}={})=>{
 const t=options.token??token
 return new Request(`https://admin.padellabs.tech${sharedReportDataBase(t)}/${path}${options.query??''}`,{method:options.method??'GET',headers:{cookie:options.cookie??`${visitorCookie(shareTokenHash(t))}=${session}`,...(options.range?{range:options.range}:{})}})
}
const rows=(...values:unknown[])=>({rows:values})
// Next wraps route requests with a proxy whose accessors use the real request.
const routeRequest=(req:Request)=>new Proxy(new NextRequest(req),{
 get(target,property){
  const value=Reflect.get(target,property,target)
  return typeof value==='function'?value.bind(target):value
 },
})
beforeEach(()=>{
 vi.clearAllMocks();m.ready.mockReturnValue(true)
 m.query.mockImplementation(async(sql:string,args:unknown[])=>{
  if(sql.includes('join report_share_visitors'))return rows(share)
  if(sql.startsWith('select exists'))return rows({manual:false,canonical:true})
  if(sql.includes('from public.match_video_uploads'))return args[2]&&args[2]!==video?rows():rows(upload)
  if(sql.includes('from lab_vision_jobs j join'))return args[0]===job?rows(analysis):rows()
  if(sql.includes('from lab_vision_jobs where'))return rows(analysis)
  if(sql.includes('from public.scouting_review_notes'))return rows({id:'note',author_name:'Coach',video_url:'https://example.test/match.mp4',video_seconds:20,tag:'Tactics',note:'Close the middle.',created_at:'2026-12-05T00:00:00Z'})
  return rows()
 })
 m.send.mockImplementation(async(command)=>{
  const [start,end]=command.input.Range?command.input.Range.slice(6).split('-').map(Number):[0,99]
  const bytes=Uint8Array.from({length:end-start+1},(_,i)=>start+i)
  return {ContentLength:bytes.length,Body:{transformToWebStream:()=>new ReadableStream({start(c){c.enqueue(bytes);c.close()}})}}
 })
 m.input.mockResolvedValue({jobId:job,videoId:video,matchId:match,prefix:'private/analysis/',manifest})
 m.published.mockReturnValue({events:[],jobId:job})
})

it('serves both report URL formats under their existing visitor-cookie path',()=>{
 expect(shortRoute).toBe(GET);expect(longRoute).toBe(GET)
 expect(sharedReportDataBase(token)).toBe(`/s/${token}/data`)
 expect(sharedReportDataBase('a'.repeat(43))).toBe(`/shared/report/${'a'.repeat(43)}/data`)
})
it.each(['video','video/playback','analysis',`assets/${job}/000.json`,`shot-map/${job}`,'notes'])('requires verified visitor before reading %s',async path=>{
 expect((await GET(request(path,{cookie:''}),ctx(path))).status).toBe(401)
 expect(m.query).not.toHaveBeenCalled();expect(m.send).not.toHaveBeenCalled()
})
it('rejects anonymous proxied Next requests without accessing match data',async()=>{
 const response=await GET(routeRequest(request('video',{cookie:''})),ctx('video'))
 expect(response.status).toBe(401)
 expect(m.query).not.toHaveBeenCalled();expect(m.send).not.toHaveBeenCalled()
})
it('reads the verified session from a proxied Next request and supports playback ranges',async()=>{
 const path='video/playback'
 const response=await GET(routeRequest(request(path,{query:`?video=${video}`,range:'bytes=10-19'})),ctx(path))
 expect(response.status).toBe(206)
 expect(m.query.mock.calls[0][1]).toEqual([shareTokenHash(token),shareTokenHash(session)])
 expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([10,11,12,13,14,15,16,17,18,19])
})
it('rejects invalid tokens and another report cookie before querying the database',async()=>{
 expect((await GET(request('video'),ctx('video','bad'))).status).toBe(404)
 const otherCookie=`${visitorCookie(shareTokenHash('c'.repeat(22)))}=${session}`
 expect((await GET(request('video',{cookie:otherCookie}),ctx('video'))).status).toBe(401)
 expect(m.query).not.toHaveBeenCalled()
})
it('rechecks share revocation, both expirations, and session binding on every resource request',async()=>{
 m.query.mockResolvedValue(rows())
 const response=await GET(request('video/playback',{query:`?video=${video}`}),ctx('video/playback'))
 expect(response.status).toBe(401)
 const [sql,args]=m.query.mock.calls[0]
 expect(args).toEqual([shareTokenHash(token),shareTokenHash(session)])
 for(const predicate of ['v.share_hash=s.token_hash','s.token_hash=$1','v.session_hash=$2','s.revoked_at is null','s.expires_at>now()','v.expires_at>now()'])expect(sql).toContain(predicate)
 expect(m.query).toHaveBeenCalledTimes(1);expect(m.send).not.toHaveBeenCalled()
})
it('does not trust caller match or kind parameters when listing uploaded video',async()=>{
 const response=await GET(request('video',{query:`?match=${foreign}&kind=manual&key=secret`}),ctx('video'))
 expect(response.status).toBe(200)
 const body=await response.json()
 expect(body.video).toMatchObject({id:video,offset:15,url:`/s/${token}/data/video/playback?video=${video}`})
 expect(body.canUpload).toBe(false);expect(body.video).not.toHaveProperty('directUrl');expect(body.video).not.toHaveProperty('object_key')
 expect(JSON.stringify(body)).not.toContain('private/')
 expect(m.query.mock.calls.find(([sql])=>sql.includes('from public.match_video_uploads'))?.[1]).toEqual([match,'canonical',null])
 expect(response.headers.get('cache-control')).toBe('private, no-store')
 expect(m.send).not.toHaveBeenCalled()
})
it.each(['video/playback','analysis'])('rejects a video belonging to another match for %s',async path=>{
 const response=await GET(request(path,{query:`?video=${foreign}`}),ctx(path))
 expect(response.status).toBe(path==='analysis'?200:404)
 if(path==='analysis')expect(await response.json()).toEqual({result:null,videoId:null})
 expect(m.send).not.toHaveBeenCalled()
 expect(m.query.mock.calls.find(([sql])=>sql.includes('from public.match_video_uploads'))?.[1]).toEqual([match,'canonical',foreign])
})
it('streams seek ranges and HEAD without exposing a permanent R2 URL',async()=>{
 const path='video/playback',options={query:`?video=${video}`,range:'bytes=10-19'}
 const response=await GET(request(path,options),ctx(path))
 expect(response.status).toBe(206);expect(response.headers.get('content-range')).toBe('bytes 10-19/100')
 expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([10,11,12,13,14,15,16,17,18,19])
 expect(m.send.mock.calls[0][0].input).toEqual({Bucket:'private',Key:'private/match.mp4',Range:'bytes=10-19'})
 m.send.mockClear()
 const head=await HEAD(request(path,{...options,method:'HEAD'}),ctx(path))
 expect(head.status).toBe(200);expect(head.headers.get('content-length')).toBe('100');expect(await head.text()).toBe('');expect(m.send).not.toHaveBeenCalled()
})
it('rejects invalid and unsatisfiable ranges before R2 access',async()=>{
 const path='video/playback'
 for(const range of ['bytes=100-','bytes=0-1,5-6'])expect((await GET(request(path,{query:`?video=${video}`,range}),ctx(path))).status).toBe(416)
 expect(m.send).not.toHaveBeenCalled()
})
it('returns persisted analysis with only a share-scoped asset base',async()=>{
 const response=await GET(request('analysis',{query:`?video=${video}`}),ctx('analysis'))
 const body=await response.json()
 expect(body).toMatchObject({videoId:video,result:{id:job,manifest,assetBase:`/s/${token}/data/assets/${job}/`}})
 expect(JSON.stringify(body)).not.toContain('private/');expect(JSON.stringify(body)).not.toContain('/api/internal/')
 expect(m.query.mock.calls.find(([sql])=>sql.includes('from lab_vision_jobs where'))?.[1]).toEqual([video])
 expect(m.send).not.toHaveBeenCalled()
})
it.each([`assets/${foreign}/000.json`,`shot-map/${foreign}`])('blocks another match analysis at %s',async path=>{
 expect((await GET(request(path),ctx(path))).status).toBe(404)
 expect(m.query.mock.calls.find(([sql])=>sql.includes('from lab_vision_jobs j join'))?.[1]).toEqual([foreign,match,'canonical'])
 expect(m.send).not.toHaveBeenCalled();expect(m.input).not.toHaveBeenCalled()
})
it.each(['../../secret','000.json%2fsecret','-01.json','002.json','movement-002.json'])('rejects invalid or out-of-range analysis asset %s',async file=>{
 const path=`assets/${job}/${file}`
 const response=await GET(request(path),{params:Promise.resolve({token,resource:['assets',job,file]})})
 expect([400,404]).toContain(response.status);expect(m.send).not.toHaveBeenCalled()
})
it('reads only a validated chunk under the bound analysis prefix',async()=>{
 const path=`assets/${job}/movement-001.json`,response=await GET(request(path,{query:'?key=another-match'}),ctx(path))
 expect(response.status).toBe(200)
 expect(m.send.mock.calls[0][0].input).toEqual({Bucket:'private',Key:'private/analysis/movement-001.json'})
 expect(response.headers.get('content-type')).toBe('application/json');expect(response.headers.get('cache-control')).toBe('private, no-store')
 await response.body?.cancel()
})
it('rejects oversized published assets',async()=>{
 const cancel=vi.fn()
 m.send.mockResolvedValue({ContentLength:24*1024*1024+1,Body:{transformToWebStream:()=>new ReadableStream({cancel})}})
 const path=`assets/${job}/000.json`
 expect((await GET(request(path),ctx(path))).status).toBe(503);expect(cancel).toHaveBeenCalled()
})
it('returns saved shot map only after authorization and exact match binding',async()=>{
 const path=`shot-map/${job}`,response=await GET(request(path),ctx(path))
 expect(await response.json()).toEqual({events:[],jobId:job})
 expect(m.input).toHaveBeenCalledWith(analysis,match,'canonical',expect.anything())
 expect(m.build).not.toHaveBeenCalled()
})
it('exposes match review notes without author account IDs or write queries',async()=>{
 const response=await GET(request('notes',{query:`?match=${foreign}`}),ctx('notes'))
 expect((await response.json()).notes).toHaveLength(1)
 const [sql,args]=m.query.mock.calls.find(([sql])=>sql.includes('from public.scouting_review_notes'))!
 expect(sql).toContain('canonical_match_id=$1');expect(sql).not.toContain('author_user_id');expect(args).toEqual([match])
 expect(m.query.mock.calls.every(([sql])=>sql.trimStart().startsWith('select'))).toBe(true)
})
it('fails closed on unavailable storage without leaking internal errors',async()=>{
 m.send.mockRejectedValue(Error('secret access key'))
 const path='video/playback',response=await GET(request(path,{query:`?video=${video}`}),ctx(path))
 expect(response.status).toBe(503);expect(await response.text()).not.toContain('secret')
})
it('supports explicit manual snapshots and safely infers legacy namespaces',async()=>{
 m.query.mockResolvedValue(rows({manual:true,canonical:false}))
 expect(await resolveShareMatchKind({match_id:match,snapshot:{matchKind:'manual'}})).toBe('manual')
 expect(m.query).not.toHaveBeenCalled()
 expect(await resolveShareMatchKind({match_id:match,snapshot:{}})).toBe('manual')
 for(const namespace of [{manual:true,canonical:true},{manual:false,canonical:false}]){m.query.mockResolvedValue(rows(namespace));expect(await resolveShareMatchKind({match_id:match})).toBeNull()}
 expect(await resolveShareMatchKind({match_id:match,snapshot:{matchKind:'unexpected'}})).toBeNull()
})
it('binds manual video and notes to the manual namespace regardless of caller parameters',async()=>{
 const original=m.query.getMockImplementation()!
 m.query.mockImplementation(async(sql:string,args:unknown[])=>sql.includes('join report_share_visitors')?rows({...share,snapshot:{matchKind:'manual'}}):original(sql,args))
 expect((await GET(request('video',{query:'?kind=canonical'}),ctx('video'))).status).toBe(200)
 expect((await GET(request('notes',{query:'?kind=canonical'}),ctx('notes'))).status).toBe(200)
 expect(m.query.mock.calls.find(([sql])=>sql.includes('from public.match_video_uploads'))?.[1]).toEqual([match,'manual',null])
 expect(m.query.mock.calls.find(([sql])=>sql.includes('from public.scouting_review_notes'))?.[0]).toContain('manual_match_id=$1')
})
it('stops ambiguous legacy shares before loading video or analysis resources',async()=>{
 m.query.mockImplementation(async(sql:string)=>sql.includes('join report_share_visitors')?rows({...share,snapshot:{}}):rows({manual:true,canonical:true}))
 expect((await GET(request('video'),ctx('video'))).status).toBe(404)
 expect(m.query).toHaveBeenCalledTimes(2);expect(m.send).not.toHaveBeenCalled()
})
