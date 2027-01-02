import {pgPool} from '@/lib/db'
import {ProjectError,isUuid,parseProject,type ScoutingProject,type ListedProject,type ProjectMutation} from './rules'
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
export const localProjectStorage=()=>process.env.NODE_ENV==='development'&&process.env.PADEL_LOCAL_PREVIEW==='1'
// Optional local inspection of the signed-in account's hosted projects. Sharing
// remains disabled by localProjectStorage, and all definition writes are blocked.
export const hostedPreview=()=>localProjectStorage()&&process.env.PADEL_HOSTED_PROJECTS_READ_ONLY==='1'
type RecordRow=ScoutingProject & {deleted?:boolean}
export function applyMutation(rows:RecordRow[],mutation:ProjectMutation):RecordRow[]{
 const id=mutation.action==='save'?mutation.project.id:mutation.id,old=rows.find(p=>p.id===id)
 const revision=mutation.action==='save'?mutation.project.revision:mutation.revision
 if(old?.deleted||old&&old.revision!==revision||!old&&revision!==0)throw new ProjectError('This project changed. Reload projects before editing again.',409)
 if(mutation.action==='delete'){
  if(!old)throw new ProjectError('Project not found.',404)
  return rows.map(p=>p.id===id?{...p,revision:p.revision+1,deleted:true}:p)
 }
 const next=mutation.project
 if(rows.some(p=>!p.deleted&&p.id!==id&&p.name.toLowerCase()===next.name.toLowerCase()))throw new ProjectError('A project with this name already exists.',409)
 if(!old&&rows.filter(p=>!p.deleted).length>=100)throw new ProjectError('You can save up to 100 projects.')
 return [...rows.filter(p=>p.id!==id),{...next,revision:revision+1}]
}
const localPath=(userId:string)=>path.join(process.cwd(),'.local','scouting-projects',encodeURIComponent(userId)+'.json')
async function localRows(userId:string):Promise<RecordRow[]>{
 try{const data:unknown=JSON.parse(await readFile(localPath(userId),'utf8'));if(!Array.isArray(data))throw Error('Invalid local projects');return data.map(r=>({...parseProject(r),deleted:r.deleted===true}))}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e}
}
const state=globalThis as typeof globalThis & {projectWriteQueue?:Promise<unknown>}
const listSql='select id,name,definition,revision,deleted_at from public.scouting_projects where user_id=$1 order by created_at,id'
type DbRow={id:string;name:string;definition:ScoutingProject;revision:number;deleted_at:string|null}
const fromDb=(r:DbRow):RecordRow=>({...parseProject({...r.definition,id:r.id,name:r.name,revision:r.revision}),...(isUuid(r.definition.excludeRetiredMatchId)?{excludeRetiredMatchId:r.definition.excludeRetiredMatchId}:{}),deleted:!!r.deleted_at})
// Shared handles use a separate namespace. The mutation parser accepts only UUIDs,
// and the write path below always reads the actor's own rows, including tombstones.
const visibleSql=`select p.id,p.name,p.definition,p.revision,p.deleted_at,p.created_at,null::uuid as share_id,p.scouter_share_id,
 (select json_agg(json_build_object('id',s.id,'email',u.email) order by s.created_at)
  from public.scouting_project_shares s join public.users u on u.id=s.recipient_id
  where s.owner_id=p.user_id and s.project_id=p.id) as shares
 from public.scouting_projects p where p.user_id=$1 and p.deleted_at is null
 union all
 select p.id,p.name,p.definition,p.revision,p.deleted_at,s.created_at,s.id,null,null
 from public.scouting_project_shares s
 join public.scouting_projects p on p.user_id=s.owner_id and p.id=s.project_id
 join public.scouting_staff_grants g on g.user_id=s.recipient_id and g.status='active'
 where s.recipient_id=$1 and p.deleted_at is null
 union all
 select p.id,p.name,p.definition,p.revision,p.deleted_at,p.created_at,p.scouter_share_id,null,null
 from public.scouting_projects p
 where p.scouter_share_id is not null and p.deleted_at is null and p.user_id<>$1
 and exists (select 1 from public.scouting_staff_grants g where g.user_id=$1 and g.status='active' and g.role='scouter')
 and not exists (select 1 from public.scouting_project_shares s where s.owner_id=p.user_id and s.project_id=p.id and s.recipient_id=$1)
 order by created_at,id`
// Keep local experiments separate from hosted definitions and sharing permissions.
async function previewOverrides():Promise<Record<string,{name?:string;excludeRetiredMatchId?:string}>>{
 if(!hostedPreview())return {}
 try{return JSON.parse(await readFile(path.join(process.cwd(),'.local','project-preview.json'),'utf8'))??{}}
 catch{return {}}
}
export async function listProjects(userId:string):Promise<ListedProject[]>{
 if(localProjectStorage()&&!hostedPreview())return (await localRows(userId)).filter(r=>!r.deleted).map(({deleted:_,...p})=>p)
 const {rows}=await pgPool().query<DbRow & {share_id:string|null;scouter_share_id:string|null;shares:ListedProject['shares']}>(visibleSql,[userId])
 const preview=await previewOverrides()
 return rows.map(row=>{
  const {deleted:_,...project}=fromDb(row)
  const override=preview[row.id]
  if(typeof override?.name==='string'&&override.name.trim())project.name=override.name.trim()
  if(isUuid(override?.excludeRetiredMatchId))project.excludeRetiredMatchId=override.excludeRetiredMatchId
  if(row.share_id)return {...project,id:'shared-'+row.share_id,shared:true}
  const shares=row.shares??[]
  if(row.scouter_share_id)shares.push({id:row.scouter_share_id,role:'scouter'})
  return shares.length?{...project,shares}:project
 })
}
export async function mutateProjects(userId:string,mutation:ProjectMutation){
 if(hostedPreview())throw new ProjectError('Project preview is read-only.',403)
 if(localProjectStorage()){
  const task=(state.projectWriteQueue??Promise.resolve()).catch(()=>{}).then(async()=>{
   const next=applyMutation(await localRows(userId),mutation),file=localPath(userId)
   await mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+randomUUID()+'.tmp'
   await writeFile(temp,JSON.stringify(next),{mode:0o600});await rename(temp,file)
  });state.projectWriteQueue=task;await task;return listProjects(userId)
 }
 const db=await pgPool().connect()
 try{
  await db.query('BEGIN')
  await db.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['projects:'+userId])
  const rows=(await db.query<DbRow>(listSql,[userId])).rows.map(fromDb)
  const next=applyMutation(rows,mutation),id=mutation.action==='save'?mutation.project.id:mutation.id,p=next.find(p=>p.id===id)!
  if(mutation.action==='delete')await db.query('update public.scouting_projects set deleted_at=now(),updated_at=now(),revision=$3 where user_id=$1 and id=$2',[userId,id,p.revision])
  else await db.query(`insert into public.scouting_projects(user_id,id,name,definition,revision) values($1,$2,$3,$4,$5)
   on conflict(user_id,id) do update set name=excluded.name,definition=(scouting_projects.definition - 'rules' - 'match') || excluded.definition,revision=excluded.revision,updated_at=now()`,[userId,id,p.name,JSON.stringify({match:p.match,rules:p.rules}),p.revision])
  await db.query('COMMIT')
 }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
 return listProjects(userId)
}
