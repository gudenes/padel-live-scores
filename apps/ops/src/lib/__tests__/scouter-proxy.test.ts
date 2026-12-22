import {expect,it,vi} from 'vitest'
import {NextRequest} from 'next/server'
vi.mock('@/lib/auth',()=>({auth:(callback:unknown)=>callback}))
import {proxy} from '../../proxy'
import {completeMatchCsvParts,fullMatchVisionData} from '../scouting/full-match-data'
import {completeMatchJsonBlob} from '../scouting/json-export'
import type {AnalysisResult} from '../scouting/use-analysis-result'
async function request(path:string,method='GET',user:any={id:'scout',isScouter:true}){
 const req=new NextRequest('https://admin.test'+path,{method}) as any
 req.auth=user?{user}:null
 return (proxy as any)(req)
}
it('routes a scouter to the scoped workspace after login',async()=>{
 for(const p of ['/','/today','/login']){
  const response=await request(p)
  expect(response.status).toBe(307)
  expect(response.headers.get('location')).toBe('https://admin.test/scouting')
 }
})
it('blocks privileged pages, API mutations and arbitrary server actions',async()=>{
 for(const [p,m] of [['/team-access','GET'],['/system/feature-flags','GET'],['/api/internal/team-access','POST'],['/scouting','POST'],['/api/internal/unknown','GET']]){
  expect((await request(p,m)).status).toBe(403)
 }
})
it('preserves administrator access and permits scoped report pages',async()=>{
 expect((await request('/team-access','GET',{id:'admin',isOperator:true})).status).toBe(200)
 expect((await request('/scouting')).status).toBe(200)
})

it('allows viewers to read reports but denies recording, tokens and administration',async()=>{
 const viewer={id:'viewer',isViewer:true},id='11111111-1111-4111-8111-111111111111'
 for(const path of ['/scouting','/scouting/methodology','/scouting/'+id+'/report','/api/internal/video-scouting/'+id,'/api/internal/manual-video-scouting/'+id]){
  expect((await request(path,'GET',viewer)).status).toBe(200)
  expect((await request(path,'POST',viewer)).status).toBe(403)
 }
 for(const path of ['/team-access','/api/internal/scouting-extension/session','/api/internal/manual-scouting-matches','/api/internal/scouting-catalog']){
  expect((await request(path,'GET',viewer)).status).toBe(403)
 }
})

it('allows extension package downloads without permitting writes or arbitrary files',async()=>{
 for(const user of [{id:'scout',isScouter:true},{id:'viewer',isViewer:true}]){
  expect((await request('/downloads/padel-nachos-scout-0.2.8.zip','GET',user)).status).toBe(200)
  expect((await request('/downloads/padel-nachos-scout-0.2.8.zip','POST',user)).status).toBe(403)
  expect((await request('/downloads/private.json','GET',user)).status).toBe(403)
 }
})

it('allows the public court background for both staff roles without opening arbitrary scouting files',async()=>{
 for(const user of [{id:'scout',isScouter:true},{id:'viewer',isViewer:true}]){
  for(const method of ['GET','HEAD']) expect((await request('/scouting/court-empty.webp',method,user)).status).toBe(200)
  expect((await request('/scouting/court-empty.webp','POST',user)).status).toBe(403)
  expect((await request('/scouting/private.webp','GET',user)).status).toBe(403)
 }
})

it.each([{id:'scout',isScouter:true},{id:'viewer',isViewer:true}])('allows full JSON and CSV exports through the proxy for $id',async user=>{
 const id='11111111-1111-4111-8111-111111111111'
 const assetBase='/api/internal/lab-vision/assets/'+id+'/'
 const analysis={id,videoId:'video',assetBase,manifest:{start:0.02,end:10014.014667,movement:{version:1}}} as AnalysisResult
 const fetcher=vi.fn(async (path:string)=>{
  const permission=await request(path,'GET',user)
  if(permission.status!==200)return permission
  if(path.includes('/shot-map/'))return Response.json({events:[]})
  if(path.includes('/movement-'))return Response.json({data:{p0:[]},motion:{p0:[]}})
  return Response.json({rows:[]})
 })
 vi.stubGlobal('fetch',fetcher)
 try{
  const computerVision=await fullMatchVisionData(id,false,analysis)
  expect(computerVision.trackingChunks).toHaveLength(167)
  expect(computerVision.movementChunks).toHaveLength(167)
  expect(fetcher).toHaveBeenCalledTimes(335)
  const blob=await completeMatchJsonBlob({computerVision})
  expect(JSON.parse(await blob.text()).computerVision.movementChunks[166].file).toBe('movement-166.json')
  expect(completeMatchCsvParts({computerVision}).join('')).toContain('movement-166.json')
 }finally{vi.unstubAllGlobals()}
},15000)

it('keeps published movement access read-only and limited to numbered JSON files',async()=>{
 const base='/api/internal/lab-vision/assets/11111111-1111-4111-8111-111111111111/'
 for(const user of [{id:'scout',isScouter:true},{id:'viewer',isViewer:true}]){
  for(const method of ['GET','HEAD'])expect((await request(base+'movement-1000.json',method,user)).status).toBe(200)
  for(const method of ['POST','PUT','PATCH','DELETE'])expect((await request(base+'movement-000.json',method,user)).status).toBe(403)
  for(const file of ['movement-01.json','movement-12345.json','movement-manifest.json','movement-000.json/extra','movement-000.csv','secret.json']){
   expect((await request(base+file,'GET',user)).status).toBe(403)
  }
 }
})
