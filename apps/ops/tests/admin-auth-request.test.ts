import {describe,it,expect} from 'vitest'
import {NextRequest} from 'next/server'
import {publicAdminAuthRequest} from '../src/lib/admin-auth-request'

describe('public authentication request',()=>{
 for(const host of ['admin.padelnachos.com','admin.padellabs.tech']) {
  it(`uses public callback URL for ${host}`,()=>{
   const request=new NextRequest('http://localhost:8080/api/auth/callback/google?code=test&state=test',{headers:{'x-forwarded-host':host,'x-forwarded-proto':'https',cookie:'test=cookie'}})
   const result=publicAdminAuthRequest(request,true)
   expect(result.url).toBe(`https://${host}/api/auth/callback/google?code=test&state=test`)
   expect(result.headers.get('cookie')).toBe('test=cookie')
  })
 }
 it('retains the request body and method',async()=>{
  const request=new NextRequest('http://localhost:8080/api/auth/callback/credentials',{method:'POST',headers:{host:'admin.padellabs.tech','x-forwarded-proto':'https'},body:'test=value'})
  const result=publicAdminAuthRequest(request,true)
  expect(result.method).toBe('POST')
  expect(await result.text()).toBe('test=value')
 })
 it('rejects unapproved forwarded hosts',()=>{
  expect(()=>publicAdminAuthRequest(new NextRequest('http://localhost:8080/api/auth/session',{headers:{'x-forwarded-host':'attacker.example','x-forwarded-proto':'https'}}),true)).toThrow('Unrecognized admin host')
 })
})
