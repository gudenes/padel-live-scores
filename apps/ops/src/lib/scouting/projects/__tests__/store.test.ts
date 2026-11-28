import {mkdtemp,rm} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {describe,it,expect,vi,afterEach} from 'vitest'
const db=vi.hoisted(()=>({query:vi.fn(),connect:vi.fn()}))
vi.mock('@/lib/db',()=>({pgPool:()=>db}))
import {listProjects,mutateProjects,localProjectStorage} from '../store'
import type {ScoutingProject} from '../rules'
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs()})
describe('local project persistence',()=>{
 it('keeps account-separated files, serializes concurrent saves, survives reload and never writes to the database',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'scouting-project-store-'))
  vi.stubEnv('NODE_ENV','development');vi.stubEnv('PADEL_LOCAL_PREVIEW','1');vi.spyOn(process,'cwd').mockReturnValue(directory)
  const project:ScoutingProject={id:'00000000-0000-4000-8000-000000000010',name:'Pair',revision:0,match:'all',rules:[{field:'round',value:'final'}]}
  try{
   await Promise.all([mutateProjects('account-a',{action:'save',project}),mutateProjects('account-b',{action:'save',project:{...project,name:'Other'}})])
   expect((await listProjects('account-a')).map(p=>p.name)).toEqual(['Pair'])
   expect((await listProjects('account-b')).map(p=>p.name)).toEqual(['Other'])
   const race=await Promise.allSettled([mutateProjects('account-a',{action:'save',project:{...project,revision:1,name:'Updated'}}),mutateProjects('account-a',{action:'save',project:{...project,revision:1,name:'Stale'}})])
   expect(race.map(r=>r.status)).toEqual(['fulfilled','rejected'])
   expect((await listProjects('account-a'))[0]).toMatchObject({name:'Updated',revision:2})
   await mutateProjects('account-a',{action:'delete',id:project.id,revision:2})
   expect(await listProjects('account-a')).toEqual([]);expect(await listProjects('account-b')).toHaveLength(1)
   expect(db.query).not.toHaveBeenCalled();expect(db.connect).not.toHaveBeenCalled()
  }finally{await rm(directory,{recursive:true,force:true})}
 })
 it('cannot enable file storage in production',()=>{vi.stubEnv('NODE_ENV','production');vi.stubEnv('PADEL_LOCAL_PREVIEW','1');expect(localProjectStorage()).toBe(false)})
})
