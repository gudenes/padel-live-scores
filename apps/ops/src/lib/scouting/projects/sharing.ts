import {pgPool} from '@/lib/db'
import {isUuid,ProjectError} from './rules'
import {localProjectStorage} from './store'

export async function changeProjectShare(owner:string, input:{id?:unknown;action?:unknown;email?:unknown;shareId?:unknown}){
 const {id,action,shareId}=input
 const email=typeof input.email==='string'?input.email.trim().toLowerCase():''
 if(localProjectStorage())throw new ProjectError('Sharing requires a hosted project.',403)
 if(!isUuid(id)||(action!=='share'&&action!=='revoke'))throw new ProjectError('Invalid share request.')
 if(action==='share'&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))throw new ProjectError('Enter a valid team email.')
 if(action==='revoke'&&!isUuid(shareId))throw new ProjectError('Invalid share.')
 const db=await pgPool().connect()
 try{
  await db.query('begin')
  // Coordinate with Team access so suspension cannot race a grant.
  await db.query('select pg_advisory_xact_lock(728491031)')
  const actor=await db.query(`select 1 from public.operators where user_id=$1 union all
   select 1 from public.scouting_staff_grants where user_id=$1 and role='admin' and status='active'`,[owner])
  if(!actor.rows.length)throw new ProjectError('Administrator access required.',403)
  const project=await db.query('select scouter_share_id from public.scouting_projects where user_id=$1 and id=$2 and deleted_at is null for update',[owner,id])
  if(!project.rows.length)throw new ProjectError('Project not found.',404)
  if(action==='share'){
   const recipient=await db.query(`select g.user_id from public.scouting_staff_grants g
    join public.users u on u.id=g.user_id and lower(trim(u.email))=g.email
    where g.status='active' and g.email=$1 and g.user_id<>$2`,[email,owner])
   if(recipient.rows.length!==1)throw new ProjectError('Use the email of an active team member who has signed in.',404)
   const result=await db.query(`insert into public.scouting_project_shares(owner_id,project_id,recipient_id)
    values ($1,$2,$3) on conflict do nothing returning id`,[owner,id,recipient.rows[0].user_id])
   if(!result.rows.length)throw new ProjectError('This person already has access.',409)
   await db.query("insert into public.scouting_access_audit(actor_user_id,action,target,details) values ($1,'project.shared',$2,$3)",[owner,id,JSON.stringify({shareId:result.rows[0].id,recipient:recipient.rows[0].user_id})])
  }else if(project.rows[0].scouter_share_id===shareId){
   await db.query('update public.scouting_projects set scouter_share_id=null where user_id=$1 and id=$2 and scouter_share_id=$3',[owner,id,shareId])
   await db.query("insert into public.scouting_access_audit(actor_user_id,action,target,details) values ($1,'project.revoked',$2,$3)",[owner,id,JSON.stringify({shareId,role:'scouter'})])
  }else{
   const result=await db.query('delete from public.scouting_project_shares where owner_id=$1 and project_id=$2 and id=$3 returning recipient_id',[owner,id,shareId])
   if(!result.rows.length)throw new ProjectError('Share not found.',404)
   await db.query("insert into public.scouting_access_audit(actor_user_id,action,target,details) values ($1,'project.revoked',$2,$3)",[owner,id,JSON.stringify({shareId,recipient:result.rows[0].recipient_id})])
  }
  await db.query('commit')
 }catch(error){await db.query('rollback');throw error}finally{db.release()}
}
