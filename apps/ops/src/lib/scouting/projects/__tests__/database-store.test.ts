import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import {beforeAll,afterAll,it,expect,vi} from 'vitest'
const handle=vi.hoisted(()=>({db:null as unknown as PGlite}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query:(sql:string,params:unknown[])=>handle.db.query(sql,params),connect:async()=>({query:(sql:string,params:unknown[])=>handle.db.query(sql,params),release:()=>{}})})}))
import {listProjects,mutateProjects} from '../store'
import {changeProjectShare} from '../sharing'
import {parseMutation} from '../rules'
import type {ScoutingProject} from '../rules'
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
const project:ScoutingProject={id:'00000000-0000-4000-8000-000000000010',name:'Tapia & Coello',revision:0,match:'all',rules:[{field:'round',value:'final'}]}
beforeAll(async()=>{
 handle.db=new PGlite();vi.stubEnv('NODE_ENV','production')
 await handle.db.exec('create table public.users(id uuid primary key);create role anon;create role authenticated;create role service_role;')
 await handle.db.query('insert into users values($1),($2)',[a,b])
 const migration=readFileSync(new URL('../../../../../../../supabase/migrations/20261128220000_scouting_projects.sql',import.meta.url),'utf8')
 await handle.db.exec(migration);await handle.db.exec(migration)
 const shares=readFileSync(new URL('../../../../../../../supabase/migrations/20261222143000_scouting_project_shares.sql',import.meta.url),'utf8')
 await handle.db.exec(shares);await handle.db.exec(shares)
 const access=readFileSync(new URL('../../../../../../../supabase/migrations/20261227180000_scouting_project_scouter_access.sql',import.meta.url),'utf8')
 await handle.db.exec(access);await handle.db.exec(access)
 await handle.db.exec(`alter table users add column email text;
 create table operators(user_id uuid);
 create table scouting_staff_grants(user_id uuid,email text,status text,role text);
 create table scouting_access_audit(actor_user_id uuid,action text,target text,details jsonb);`)
 await handle.db.query("update users set email='scout@example.org' where id=$1",[b])
 await handle.db.query('insert into operators values($1)',[a])
 await handle.db.query("insert into scouting_staff_grants values($1,'scout@example.org','active','scouter')",[b])
},30000)
afterAll(async()=>{vi.unstubAllEnvs();await handle.db.close()})
it('persists account-owned projects through the production store, rejects stale revisions, and isolates deletes',async()=>{
 await mutateProjects(a,{action:'save',project})
 await mutateProjects(b,{action:'save',project:{...project,name:'Other account'}})
 expect((await listProjects(a))[0]).toMatchObject({name:'Tapia & Coello',revision:1})
 await expect(mutateProjects(a,{action:'save',project})).rejects.toThrow('changed')
 await mutateProjects(a,{action:'save',project:{...project,revision:1,name:'Updated project'}})
 expect((await listProjects(a))[0].revision).toBe(2)
 await mutateProjects(a,{action:'delete',id:project.id,revision:2})
 expect(await listProjects(a)).toEqual([])
 expect((await listProjects(b))[0].name).toBe('Other account')
 await expect(mutateProjects(a,{action:'save',project})).rejects.toThrow('changed')
})
it('denies direct access to account projects from public database roles',async()=>{
 await handle.db.exec('set role authenticated')
 try{await expect(handle.db.query('select * from public.scouting_projects')).rejects.toThrow(/permission denied/)}finally{await handle.db.exec('reset role')}
})
it('shares live rules without crossing ownership, even with identical project UUIDs',async()=>{
 const id='00000000-0000-4000-8000-000000000022'
 const share={action:'share',id,email:'Scout@example.org'}
 const owned={...project,id,name:'Finals'}
 await mutateProjects(a,{action:'save',project:owned})
 await mutateProjects(b,{action:'save',project:{...owned,name:'Private'}})
 await expect(changeProjectShare(b,share)).rejects.toMatchObject({status:403})
 await expect(changeProjectShare(a,{...share,id:project.id})).rejects.toMatchObject({status:404})
 await expect(changeProjectShare(a,{...share,email:'unknown@example.org'})).rejects.toMatchObject({status:404})
 await changeProjectShare(a,share)
 await expect(changeProjectShare(a,share)).rejects.toMatchObject({status:409})
 const member=(await listProjects(a))[0].shares![0]
 const shared=(await listProjects(b)).find(p=>p.shared)!
 expect(shared).toMatchObject({name:'Finals',id:'shared-'+member.id})
 expect(shared.shares).toBeUndefined()
 expect(()=>parseMutation({action:'save',project:shared})).toThrow()
 expect(()=>parseMutation({action:'delete',id:shared.id,revision:1})).toThrow()
 await mutateProjects(a,{action:'save',project:{...owned,name:'Live update',revision:1,rules:[{field:'tier',value:'finals'}]}})
 expect((await listProjects(b)).find(p=>p.shared)).toMatchObject({name:'Live update',revision:2,rules:[{field:'tier',value:'finals'}]})
 await handle.db.exec("update scouting_staff_grants set status='suspended'")
 expect((await listProjects(b)).some(p=>p.shared)).toBe(false)
 await changeProjectShare(a,{action:'revoke',id,shareId:member.id})
 await handle.db.exec("update scouting_staff_grants set status='active'")
 expect((await listProjects(b)).some(p=>p.shared)).toBe(false)
 expect((await listProjects(b)).some(p=>p.name==='Private')).toBe(true)
 expect((await handle.db.query('select action from scouting_access_audit')).rows).toEqual([{action:'project.shared'},{action:'project.revoked'}])
 await changeProjectShare(a,share)
 await mutateProjects(a,{action:'delete',id,revision:2})
 expect((await listProjects(b)).some(p=>p.shared)).toBe(false)
 await handle.db.exec('set role authenticated')
 try{await expect(handle.db.query('select * from scouting_project_shares')).rejects.toThrow(/permission denied/)}finally{await handle.db.exec('reset role')}
})

it('follows active scouter grants on first sign-in and drops access when suspended, downgraded or revoked',async()=>{
 const id='00000000-0000-4000-8000-000000000033'
 await mutateProjects(a,{action:'save',project:{...project,id,name:'Team project'}})
 const {rows:[{token}]}=await handle.db.query<{token:string}>('update scouting_projects set scouter_share_id=gen_random_uuid() where user_id=$1 and id=$2 returning scouter_share_id as token',[a,id])
 const visible=async()=> (await listProjects(b)).filter(p=>p.name==='Team project')
 await handle.db.exec('update scouting_staff_grants set user_id=null')
 expect(await visible()).toHaveLength(0)
 await handle.db.query('update scouting_staff_grants set user_id=$1',[b])
 const [shared]=await visible()
 expect(shared).toMatchObject({shared:true,id:'shared-'+token})
 expect(shared.shares).toBeUndefined()
 expect(()=>parseMutation({action:'save',project:shared})).toThrow()
 expect((await listProjects(a)).find(p=>p.id===id)?.shares).toContainEqual({id:token,role:'scouter'})
 await handle.db.exec("update scouting_staff_grants set role='viewer'")
 expect(await visible()).toHaveLength(0)
 await handle.db.exec("update scouting_staff_grants set role='scouter',status='suspended'")
 expect(await visible()).toHaveLength(0)
 await handle.db.exec("update scouting_staff_grants set status='active'")
 await changeProjectShare(a,{action:'share',id,email:'scout@example.org'})
 expect(await visible()).toHaveLength(1)
 await changeProjectShare(a,{action:'revoke',id,shareId:token})
 expect(await visible()).toHaveLength(1)
 const member=(await listProjects(a)).find(p=>p.id===id)!.shares![0]
 await changeProjectShare(a,{action:'revoke',id,shareId:member.id})
 expect(await visible()).toHaveLength(0)
})
