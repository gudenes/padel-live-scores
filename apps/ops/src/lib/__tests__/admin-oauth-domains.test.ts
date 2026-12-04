import {it,expect} from 'vitest'
import {Auth,raw,skipCSRFCheck,type AuthConfig} from '@auth/core'
import Google from '@auth/core/providers/google'
import {PRIMARY_ADMIN_ORIGIN,adminRequestOrigin} from '../admin-origins'
import {NextRequest} from 'next/server'
import {publicAdminAuthRequest} from '../admin-auth-request'
import {sessionCookie} from '../auth-cookie'
const secret='test-only-domain-transition-secret-at-least-32-characters'
function config(origin:string):AuthConfig {
 return {secret,trustHost:true,basePath:'/api/auth',redirectProxyUrl:PRIMARY_ADMIN_ORIGIN+'/api/auth',cookies:{sessionToken:sessionCookie(true,origin)},providers:[Google({clientId:'test-client',clientSecret:'test-secret',authorization:{url:'https://accounts.google.com/o/oauth2/v2/auth'},token:'https://oauth2.googleapis.com/token',userinfo:'https://openidconnect.googleapis.com/v1/userinfo'})]}
}
it('sends Labs Google sign-in through the existing callback and returns signed state to Labs',async()=>{
 const origin='https://admin.padellabs.tech'
 const request=new Request(origin+'/api/auth/signin/google',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'callbackUrl='+encodeURIComponent(origin+'/scouting')})
 const result=await Auth(request,{...config(origin),raw,skipCSRFCheck})
 const google=new URL(result.redirect!)
 expect(google.origin).toBe('https://accounts.google.com')
 expect(google.searchParams.get('redirect_uri')).toBe(PRIMARY_ADMIN_ORIGIN+'/api/auth/callback/google')
 expect(google.searchParams.get('state')).toBeTruthy()
 const internalCallback=new NextRequest('http://localhost:8080/api/auth/callback/google?'+new URLSearchParams({state:google.searchParams.get('state')!,code:'test-code'}),{headers:{'x-forwarded-host':'admin.padelnachos.com','x-forwarded-proto':'https'}})
 const proxy=await Auth(publicAdminAuthRequest(internalCallback,true),config(PRIMARY_ADMIN_ORIGIN))
 const redirect=new URL(proxy.headers.get('location')!)
 expect(redirect.origin).toBe(origin)
 expect(redirect.pathname).toBe('/api/auth/callback/google')
 expect(redirect.searchParams.get('code')).toBe('test-code')
 expect(result.cookies?.find(c=>c.name.includes('pkce'))?.options).toMatchObject({httpOnly:true,secure:true,sameSite:'lax'})
})
it('keeps the existing Google callback for primary-domain sign-in',async()=>{
 const result=await Auth(new Request(PRIMARY_ADMIN_ORIGIN+'/api/auth/signin/google',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'callbackUrl=%2F'}),{...config(PRIMARY_ADMIN_ORIGIN),raw,skipCSRFCheck})
 expect(new URL(result.redirect!).searchParams.get('redirect_uri')).toBe(PRIMARY_ADMIN_ORIGIN+'/api/auth/callback/google')
})
it('rejects a forged proxy state rather than redirecting to an arbitrary host',async()=>{
 const response=await Auth(new Request(PRIMARY_ADMIN_ORIGIN+'/api/auth/callback/google?state=forged&code=test'),config(PRIMARY_ADMIN_ORIGIN))
 expect(new URL(response.headers.get('location')!).origin).toBe(PRIMARY_ADMIN_ORIGIN)
 expect(()=>adminRequestOrigin(new Headers({'x-forwarded-host':'attacker.test'}),true)).toThrow()
})
