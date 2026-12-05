import {expect,it,vi} from 'vitest'
import {NextRequest,type NextFetchEvent} from 'next/server'
vi.mock('@/lib/auth',()=>({auth:(handler:(request:unknown)=>unknown)=>Promise.resolve((request:NextRequest)=>handler({nextUrl:request.nextUrl,url:request.url,method:request.method,auth:{user:{id:'viewer',isViewer:true}}}))}))
import {proxy} from '../src/proxy'

it.each([`/s/${'a'.repeat(22)}/data/video`,`/shared/report/${'a'.repeat(43)}/data/assets/id/000.json`])('allows a verified-report handler to authorize read access for %s',async path=>{
 for(const method of ['GET','HEAD']){
  const response=await proxy(new NextRequest(`https://admin.padellabs.tech${path}`,{method}),{} as NextFetchEvent)
  expect(response?.headers.get('x-middleware-next')).toBe('1')
 }
})
it('does not grant write or unrelated admin access through the shared read exception',async()=>{
 for(const path of [`/s/${'a'.repeat(22)}/data/video`,'/api/internal/lab-vision/workspace']){
  const response=await proxy(new NextRequest(`https://admin.padellabs.tech${path}`,{method:'POST'}),{} as NextFetchEvent)
  expect(response?.status).toBe(403)
 }
})
