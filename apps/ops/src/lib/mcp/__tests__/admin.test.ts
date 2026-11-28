import {beforeAll,afterAll,beforeEach,it,expect,vi} from 'vitest'
import {PGlite} from '@electric-sql/pglite'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
const state=vi.hoisted(()=>({db:null as unknown as PGlite,user:null as null|{id:string;isOperator:boolean},recheck:true}))
vi.mock('@/lib/auth',()=>({auth:async()=>({user:state.user})}))
vi.mock('@/lib/db',()=>({pgPool:()=>({
 query:async(sql:string,args?:unknown[])=>{const r=await state.db.query(sql,args);return {...r,rowCount:r.rows.length||r.affectedRows}},
 connect:async()=>({query:async(sql:string,args?:unknown[])=>{
  if(sql.includes('pg_advisory_xact_lock'))return {rows:[],rowCount:0}
  if(sql.includes('SELECT 1 FROM public.operators')&&!state.recheck)return {rows:[],rowCount:0}
  const r=await state.db.query(sql,args);return {...r,rowCount:r.rows.length||r.affectedRows}
 },release:()=>{}})
})}))
import {GET,POST} from '../../../app/api/internal/mcp-access/route'
import {authorizeUser,bindMcpGrant,exchangeToken,registerClient,validateAuthorization,validRedirect,MCP_RESOURCE} from '../oauth'
import {authenticateMcp,assertActiveGrant} from '../access'
const actor='00000000-0000-4000-8000-000000000001'
const migration=readFileSync(new URL('../../../../../../supabase/migrations/20261128230000_sports_mcp.sql',import.meta.url),'utf8')
const request=(action:string,email='analyst@example.test',origin='https://admin.padelnachos.com')=>new Request('https://admin.padelnachos.com/api/internal/mcp-access',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({action,email})})
const tokenRequest=(token:string)=>new Request('https://admin.padelnachos.com/api/mcp',{headers:{authorization:`Bearer ${token}`}})
beforeAll(async()=>{
 state.db=new PGlite()
 await state.db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE TABLE users(id uuid PRIMARY KEY,email text,"emailVerified" timestamptz);
 INSERT INTO users(id,email) VALUES('${actor}','analyst@example.test');CREATE TABLE operators(user_id uuid);INSERT INTO operators VALUES('${actor}');
 CREATE TABLE scouting_staff_grants(user_id uuid,role text,status text);`)
 for(const match of migration.split('FOREACH relation_name IN ARRAY ARRAY[')[1].split('] LOOP')[0].matchAll(/'([a-z_]+)'/g))await state.db.exec(`CREATE TABLE public.${match[1]}(id int);`)
 await state.db.exec(migration)
 await state.db.exec(readFileSync(new URL('../../../../../../supabase/migrations/20261128231000_sports_mcp_oauth.sql',import.meta.url),'utf8'))
},30000)
afterAll(async()=>state.db.close())
beforeEach(async()=>{state.user={id:actor,isOperator:true};state.recheck=true;await state.db.exec('TRUNCATE sports_mcp_grants,sports_mcp_audit,sports_mcp_oauth_codes,sports_mcp_oauth_tokens,sports_mcp_oauth_clients RESTART IDENTITY')})
it('grants once, lists without secrets, rotates and revokes working credentials',async()=>{
 const granted=await POST(request('grant',' Analyst@Example.Test '));expect(granted.status).toBe(200)
 const {token}=await granted.json();const oldGrant=await authenticateMcp(tokenRequest(token));expect(oldGrant).toBeTruthy()
 const list=await (await GET()).json();expect(list.grants[0].email).toBe('analyst@example.test');expect(JSON.stringify(list)).not.toContain(token);expect(JSON.stringify(list)).not.toContain('token_hash')
 expect((await POST(request('grant'))).status).toBe(409)
 const {token:rotated}=await (await POST(request('rotate'))).json()
 await expect(authenticateMcp(tokenRequest(token))).rejects.toMatchObject({status:401})
 await expect(assertActiveGrant(oldGrant)).rejects.toMatchObject({status:401})
 expect(await authenticateMcp(tokenRequest(rotated))).toBeTruthy()
 expect((await POST(request('revoke'))).status).toBe(200)
 await expect(authenticateMcp(tokenRequest(rotated))).rejects.toMatchObject({status:401})
 const actions=(await state.db.query<{action:string}>('SELECT action FROM sports_mcp_audit ORDER BY id')).rows.map(r=>r.action)
 expect(actions).toEqual(['access.grant','access.rotate','access.revoke'])
})
it('enforces expiry and per-token quotas in SQL',async()=>{
 const {token}=await (await POST(request('grant'))).json()
 await state.db.exec('UPDATE sports_mcp_grants SET window_requests=60')
 await expect(authenticateMcp(tokenRequest(token))).rejects.toMatchObject({status:429})
 await state.db.exec("UPDATE sports_mcp_grants SET window_started_at=now()-interval '2 minutes'")
 expect(await authenticateMcp(tokenRequest(token))).toBeTruthy()
 await state.db.exec("UPDATE sports_mcp_grants SET expires_at=now()-interval '1 second'")
 await expect(authenticateMcp(tokenRequest(token))).rejects.toMatchObject({status:401})
})
it('blocks anonymous, non-admin, foreign-origin and newly deauthorized actors',async()=>{
 state.user=null;expect((await POST(request('grant'))).status).toBe(401);expect((await GET()).status).toBe(401)
 state.user={id:actor,isOperator:false};expect((await POST(request('grant'))).status).toBe(403)
 state.user={id:actor,isOperator:true};expect((await POST(request('grant','analyst@example.test','https://evil.test'))).status).toBe(403)
 state.recheck=false;expect((await POST(request('grant'))).status).toBe(403)
 expect((await state.db.query('SELECT * FROM sports_mcp_grants')).rows).toHaveLength(0)
})

const verifier='a'.repeat(50)
async function oauthSetup(){
 await POST(request('grant'))
 const client=await registerClient({redirect_uris:['https://claude.ai/api/mcp/auth_callback'],token_endpoint_auth_method:'none'})
 const params=new URLSearchParams({client_id:client.client_id,redirect_uri:client.redirect_uris[0],response_type:'code',code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url'),state:'opaque-state',scope:'sports:read',resource:MCP_RESOURCE})
 return {client,params}
}
it('requires a verified invited identity and enforces PKCE, code replay and client binding',async()=>{
 const {client,params}=await oauthSetup()
 await bindMcpGrant(actor,'other@example.test')
 await expect(authorizeUser(actor,params)).rejects.toMatchObject({error:'access_denied'})
 await bindMcpGrant(actor,'analyst@example.test')
 const target=new URL(await authorizeUser(actor,params))
 expect(target.searchParams.get('state')).toBe('opaque-state');expect(target.searchParams.get('iss')).toBe('https://admin.padelnachos.com')
 const exchange=new URLSearchParams({grant_type:'authorization_code',code:target.searchParams.get('code')!,client_id:client.client_id,redirect_uri:client.redirect_uris[0],code_verifier:'b'.repeat(50),resource:MCP_RESOURCE})
 await expect(exchangeToken(exchange)).rejects.toMatchObject({error:'invalid_grant'})
 exchange.set('code_verifier',verifier);exchange.set('client_id','wrong-client')
 await expect(exchangeToken(exchange)).rejects.toMatchObject({error:'invalid_grant'})
 exchange.set('client_id',client.client_id)
 const tokens=await exchangeToken(exchange)
 expect(await authenticateMcp(tokenRequest(tokens.access_token))).toBeTruthy()
 await expect(exchangeToken(exchange)).rejects.toMatchObject({error:'invalid_grant'})
 const refresh=new URLSearchParams({grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:client.client_id,resource:MCP_RESOURCE})
 const rotated=await exchangeToken(refresh)
 await expect(authenticateMcp(tokenRequest(tokens.access_token))).rejects.toMatchObject({status:401})
 await expect(exchangeToken(refresh)).rejects.toMatchObject({error:'invalid_grant'})
 expect(await authenticateMcp(tokenRequest(rotated.access_token))).toBeTruthy()
 await POST(request('revoke'))
 await expect(authenticateMcp(tokenRequest(rotated.access_token))).rejects.toMatchObject({status:401})
 await expect(exchangeToken(new URLSearchParams({grant_type:'refresh_token',refresh_token:rotated.refresh_token,client_id:client.client_id}))).rejects.toMatchObject({error:'invalid_grant'})
})
it('limits callbacks, audience, scopes and PKCE method',async()=>{
 for(const uri of ['https://evil.test/callback','http://claude.ai/api/mcp/auth_callback','https://chatgpt.com/redirect?url=https://evil.test','https://claude.ai/api/mcp/auth_callback#secret'])expect(validRedirect(uri)).toBe(false)
 const {params}=await oauthSetup()
 for(const [key,value] of [['resource','https://evil.test'],['scope','admin:write'],['code_challenge_method','plain'],['redirect_uri','https://evil.test']]){
  const bad=new URLSearchParams(params);bad.set(key,value);await expect(validateAuthorization(bad)).rejects.toThrow()
 }
 await expect(registerClient({redirect_uris:['https://evil.test']})).rejects.toThrow()
})
it('expires access tokens and invalidates OAuth on admin rotation',async()=>{
 const {client,params}=await oauthSetup();await bindMcpGrant(actor,'analyst@example.test')
 const url=new URL(await authorizeUser(actor,params))
 const tokens=await exchangeToken(new URLSearchParams({grant_type:'authorization_code',code:url.searchParams.get('code')!,client_id:client.client_id,redirect_uri:client.redirect_uris[0],code_verifier:verifier}))
 const grant=await authenticateMcp(tokenRequest(tokens.access_token))
 await state.db.exec("UPDATE sports_mcp_oauth_tokens SET access_expires_at=now()-interval '1 second'")
 await expect(authenticateMcp(tokenRequest(tokens.access_token))).rejects.toMatchObject({status:401})
 await expect(assertActiveGrant(grant)).rejects.toMatchObject({status:401})
 await POST(request('rotate'))
 await expect(exchangeToken(new URLSearchParams({grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:client.client_id}))).rejects.toMatchObject({error:'invalid_grant'})
})
