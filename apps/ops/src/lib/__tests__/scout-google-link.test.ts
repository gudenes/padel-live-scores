import {readFileSync} from 'node:fs'
import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest'
import {PGlite} from '@electric-sql/pglite'
import type {Account, Profile} from 'next-auth'
import {NextRequest} from 'next/server'
import {SignJWT,generateKeyPair} from 'jose'
import {Auth,customFetch,raw,skipCSRFCheck,type AuthConfig} from '@auth/core'
import Google from '@auth/core/providers/google'
import {PRIMARY_ADMIN_ORIGIN} from '../admin-origins'
import {sessionCookie} from '../auth-cookie'

const state=vi.hoisted(()=>({db:null as unknown as PGlite,config:null as unknown as (req:NextRequest)=>Promise<AuthConfig>}))
vi.mock('@/lib/db',()=>({
 pgPool:()=>{
  const query=async(sql:string,params?:unknown[])=>{
   const result=await state.db.query(sql,params)
   return {...result,rowCount:result.rows.length}
  }
  return {query,connect:async()=>({query,release:()=>{}})}
 }
}))
vi.mock('next-auth',()=>({default:(load:typeof state.config)=>{state.config=load;return {}}}))
import '../auth'
import {approveScoutGoogleSignIn} from '../scout-google-link'

const scout='00000000-0000-4000-8000-000000000001'
const owner='00000000-0000-4000-8000-000000000002'
const email='scout.example@gmail.com'
const account:Account={type:'oidc',provider:'google',providerAccountId:'test-google-id'}
const profile:Profile={iss:'https://accounts.google.com',email,email_verified:true,sub:account.providerAccountId}
const login={account,profile,hasSessionCookie:false}
const migration=readFileSync(new URL('../../../../../supabase/migrations/20261222153000_scout_google_link_approvals.sql',import.meta.url),'utf8')
beforeAll(async()=>{
 state.db=new PGlite()
 await state.db.exec(`
 create role anon; create role authenticated; create role service_role;
 create table users(id uuid primary key default gen_random_uuid(),email text unique,name text,image text,"emailVerified" timestamptz);
 create table operators(user_id uuid primary key);
 create table accounts(id uuid primary key default gen_random_uuid(),"userId" uuid references users(id),type text,provider text,"providerAccountId" text,unique(provider,"providerAccountId"));
 create table scouting_staff_grants(user_id uuid,email text,status text,role text,updated_at timestamptz);
 create table scouting_access_audit(actor_user_id uuid,action text,target text);
 create table scouting_project_shares(recipient_id uuid,project_id uuid);
 `)
 await state.db.exec(migration)
},30000)
beforeEach(async()=>{
 await state.db.exec(`truncate users,operators,accounts,scouting_staff_grants,scouting_access_audit,scouting_project_shares,scout_google_link_approvals;
 insert into users(id,email) values ('${scout}','${email}'),('${owner}','owner@example.org');
 insert into operators values ('${owner}');
 insert into scouting_staff_grants values ('${scout}','${email}','active','scouter',now());
 insert into scouting_project_shares values ('${scout}',gen_random_uuid());
 insert into scout_google_link_approvals(user_id,email,approved_by,grant_updated_at) select user_id,email,'${owner}',updated_at from scouting_staff_grants;`)
})
afterAll(async()=>{await state.db.close()})
async function count(sql:string){
 return (await state.db.query<{n:number}>('select count(*)::int as n from '+sql)).rows[0].n
}
it.each([
 ['unverified',{profile:{...profile,email_verified:false}}],
 ['issuer mismatch',{profile:{...profile,iss:'https://example.org'}}],
 ['subject mismatch',{profile:{...profile,sub:'other'}}],
 ['existing session',{hasSessionCookie:true}],
] as const)('rejects a pending link with %s',async(_,changes)=>{
 expect(await approveScoutGoogleSignIn({...login,...changes})).toBe(false)
 expect(await count('accounts')).toBe(0)
 expect(await count('scout_google_link_approvals where used_at is null')).toBe(1)
})
it('passes unrelated sign-ins to normal Auth.js checks without linking anyone',async()=>{
 for(const other of ['other@gmail.com','scoutexample@gmail.com','scout.example+tag@gmail.com','scout.example@example.com']){
  expect(await approveScoutGoogleSignIn({...login,profile:{...profile,email:other}})).toBe(true)
 }
 expect(await approveScoutGoogleSignIn({...login,account:{...account,provider:'other'}})).toBe(true)
 expect(await count('accounts')).toBe(0)
})
it.each([
 "update scouting_staff_grants set status='suspended'",
 "update scouting_staff_grants set role='admin'",
 "update scouting_staff_grants set updated_at=updated_at+interval '1 second'",
 "update users set email='changed@gmail.com' where id='"+scout+"'",
 "insert into users(email) values ('SCOUT.EXAMPLE@gmail.com')",
 "insert into operators values ('"+scout+"')",
 'delete from operators',
])('rejects a changed identity or grant (%s)',async sql=>{
 await state.db.exec(sql)
 expect(await approveScoutGoogleSignIn(login)).toBe(false)
 expect(await count('accounts')).toBe(0)
})
it('never reassigns an existing Google subject or adds a second identity',async()=>{
 await state.db.query("insert into accounts values(default,$1,'oidc','google',$2)",[owner,profile.sub])
 expect(await approveScoutGoogleSignIn(login)).toBe(false)
 expect(await count('accounts where "userId"=\''+owner+'\'')).toBe(1)
 await state.db.query("insert into accounts values(default,$1,'oidc','google','another-id')",[scout])
 expect(await approveScoutGoogleSignIn(login)).toBe(false)
 expect(await count('scout_google_link_approvals where used_at is null')).toBe(1)
})
it('leaves expired approvals unused and blocks direct client access',async()=>{
 await state.db.exec("update scout_google_link_approvals set approved_at=now()-interval '2 days',expires_at=now()-interval '1 day'")
 expect(await approveScoutGoogleSignIn(login)).toBe(true)
 expect(await count('accounts')).toBe(0)
 for(const role of ['anon','authenticated','service_role']){
  await state.db.exec('set role '+role)
  try{await expect(count('scout_google_link_approvals')).rejects.toThrow(/permission denied/)}
  finally{await state.db.exec('reset role')}
 }
})
it('rolls back both link and consumption if the audit write fails',async()=>{
 await state.db.exec("alter table scouting_access_audit add constraint deny_event check (false)")
 try{await expect(approveScoutGoogleSignIn(login)).rejects.toThrow()}
 finally{await state.db.exec('alter table scouting_access_audit drop constraint deny_event')}
 expect(await count('accounts')).toBe(0)
 expect(await count('scout_google_link_approvals where used_at is null')).toBe(1)
})

// Real Auth.js sign-in, redirect proxy, callback, JWT session and PG adapter.
// Only the provider transport, environment and database are local test doubles.
const labs='https://admin.padellabs.tech'
async function googleLogin(expectCollision=false){
 const {privateKey}=await generateKeyPair('RS256')
 const idToken=await new SignJWT({email,email_verified:true})
  .setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('5m')
  .setIssuer('https://accounts.google.com').setAudience('test-client')
  .setSubject(account.providerAccountId).sign(privateKey)
 async function config(url:string,cookie=''):Promise<AuthConfig>{
  const origin=new URL(url).origin
  const headers={host:new URL(url).host,'x-forwarded-proto':'https',cookie}
  const app=await state.config(new NextRequest(url,{headers}))
  return {...app,basePath:'/api/auth',secret:'test-only-domain-transition-secret-at-least-32-characters',
   redirectProxyUrl:PRIMARY_ADMIN_ORIGIN+'/api/auth',cookies:{sessionToken:sessionCookie(true,origin)},
   providers:[Google({clientId:'test-client',clientSecret:'test-only',
    authorization:{url:'https://accounts.google.com/o/oauth2/v2/auth'},
    token:'https://oauth2.googleapis.com/token',userinfo:'https://openidconnect.googleapis.com/v1/userinfo',
    [customFetch]:async url=>{
      expect(String(url)).toBe('https://oauth2.googleapis.com/token')
      return Response.json({id_token:idToken,token_type:'Bearer',access_token:'test-only',expires_in:3600})
    }})]}
 }
 const start=labs+'/api/auth/signin/google'
 const signIn=await Auth(new Request(start,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'callbackUrl=%2F'}),{...await config(start),raw,skipCSRFCheck})
 const google=new URL(signIn.redirect!)
 const callback=google.searchParams.get('redirect_uri')+'?'+new URLSearchParams({code:'test-code',state:google.searchParams.get('state')!})
 const proxy=await Auth(new Request(callback),await config(callback))
 const target=proxy.headers.get('location')!
 expect(new URL(target).origin).toBe(labs)
 const cookie=signIn.cookies!.map(c=>c.name+'='+c.value).join('; ')
 if(expectCollision){
  const response=await Auth(new Request(target,{headers:{cookie}}),{...await config(target,cookie),logger:{error:vi.fn()}})
  const redirect=new URL(response.headers.get('location')!)
  expect(redirect.origin+redirect.pathname).toBe(labs+'/login')
  expect(redirect.searchParams.get('error')).toBe('OAuthAccountNotLinked')
  return
 }
 const response=await Auth(new Request(target,{headers:{cookie}}),{...await config(target,cookie),raw})
 expect(response.redirect).toBe(labs+'/')
 const sessionCookieValue=response.cookies?.find(c=>c.name===sessionCookie(true,labs).name)
 expect(sessionCookieValue?.options?.domain).toBeUndefined()
 expect(sessionCookieValue?.value).toBeTruthy()
 const url=labs+'/api/auth/session'
 const token=sessionCookieValue!.name+'='+sessionCookieValue!.value
 const session=await Auth(new Request(url,{headers:{cookie:token}}),await config(url,token))
 return session.json()
}
it('links once, signs in as the same scouter twice and retains the project',async()=>{
 for(let attempt=0;attempt<2;attempt++){
  expect(await googleLogin()).toMatchObject({user:{id:scout,email,isScouter:true,isOperator:false}})
 }
 expect(await count('users')).toBe(2)
 expect(await count('accounts')).toBe(1)
 expect(await count('accounts a join scouting_project_shares s on s.recipient_id=a."userId"')).toBe(1)
 expect(await count("scouting_access_audit where action='google.linked'")).toBe(1)
 expect(await count('scout_google_link_approvals where used_at is not null')).toBe(1)
},30000)

it('keeps Auth.js collision protection for an existing account without approval',async()=>{
 await state.db.exec('delete from scout_google_link_approvals')
 await googleLogin(true)
 expect(await count('users')).toBe(2)
 expect(await count('accounts')).toBe(0)
},30000)
