import {it,expect,vi,afterEach} from 'vitest'
import {adminRequestOrigin,isAdminOrigin,PRIMARY_ADMIN_ORIGIN} from '../admin-origins'
import {sessionCookie} from '../auth-cookie'
import {hasAdminRequestOrigin} from '../admin-request-origin'
afterEach(()=>vi.unstubAllEnvs())
it('accepts only the two exact HTTPS admin origins and keeps the old canonical host',()=>{
 expect(PRIMARY_ADMIN_ORIGIN).toBe('https://admin.padelnachos.com')
 for(const host of ['admin.padelnachos.com','admin.padellabs.tech']){
  const origin='https://'+host
  expect(isAdminOrigin(origin)).toBe(true)
  expect(adminRequestOrigin(new Headers({'x-forwarded-host':host,'host':'internal:3000','x-forwarded-proto':'https'}),true)).toBe(origin)
 }
 for(const host of ['evil.test','admin.padellabs.tech.evil.test','admin.padellabs.tech,evil.test','user@admin.padellabs.tech'])expect(()=>adminRequestOrigin(new Headers({host}),true)).toThrow()
 for(const origin of ['null',null,'http://admin.padellabs.tech','https://admin.padellabs.tech/','https://other.padellabs.tech'])expect(isAdminOrigin(origin)).toBe(false)
})
it('retains existing production sessions and isolates the second domain cookie',()=>{
 expect(sessionCookie(true,'https://admin.padelnachos.com').options.domain).toBe('.padelnachos.com')
 expect(sessionCookie(true,'https://admin.padellabs.tech')).toMatchObject({name:'__Secure-authjs.session-token',options:{domain:undefined,secure:true,httpOnly:true,sameSite:'lax'}})
})
it('permits writes from either approved origin, not lookalikes or missing origin',()=>{
 vi.stubEnv('NODE_ENV','production')
 for(const origin of ['https://admin.padellabs.tech','https://admin.padelnachos.com'])expect(hasAdminRequestOrigin(new Request('http://internal/api',{headers:{origin}}))).toBe(true)
 for(const origin of ['https://evil.test','https://admin.padellabs.tech.evil.test','null'])expect(hasAdminRequestOrigin(new Request('http://internal/api',{headers:{origin}}))).toBe(false)
 expect(hasAdminRequestOrigin(new Request('http://internal/api'))).toBe(false)
})
it('allows loopback only outside production',()=>{
 const h=new Headers({host:'localhost:3004','x-forwarded-proto':'http'})
 expect(adminRequestOrigin(h,false)).toBe('http://localhost:3004')
 expect(()=>adminRequestOrigin(h,true)).toThrow()
})
