import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import {beforeAll,afterAll,it,expect,vi} from 'vitest'
const handle=vi.hoisted(()=>({db:null as unknown as PGlite}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query:(sql:string,params:unknown[])=>handle.db.query(sql,params),connect:async()=>({query:(sql:string,params:unknown[])=>handle.db.query(sql,params),release:()=>{}})})}))
import {listProjects,mutateProjects} from '../store'
import type {ScoutingProject} from '../rules'
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
const project:ScoutingProject={id:'00000000-0000-4000-8000-000000000010',name:'Tapia & Coello',revision:0,match:'all',rules:[{field:'round',value:'final'}]}
beforeAll(async()=>{
 handle.db=new PGlite();vi.stubEnv('NODE_ENV','production')
 await handle.db.exec('create table public.users(id uuid primary key);create role anon;create role authenticated;create role service_role;')
 await handle.db.query('insert into users values($1),($2)',[a,b])
 const migration=readFileSync(new URL('../../../../../../../supabase/migrations/20261128220000_scouting_projects.sql',import.meta.url),'utf8')
 await handle.db.exec(migration);await handle.db.exec(migration)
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
