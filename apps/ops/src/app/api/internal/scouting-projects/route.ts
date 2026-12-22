import {auth} from '@/lib/auth'
import {canViewReports} from '@/lib/scouting-permissions'
import {hasAdminRequestOrigin} from '@/lib/admin-request-origin'
import {changeProjectShare} from '@/lib/scouting/projects/sharing'
import {pgPool} from '@/lib/db'
import {listProjects,mutateProjects,localProjectStorage} from '@/lib/scouting/projects/store'
import {parseDefinition,parseMutation,ProjectError} from '@/lib/scouting/projects/rules'
import {loadProjectResults,progressLabels,type ProjectStatus} from '@/lib/scouting/projects/data'
import {parseListFilters} from '@/lib/scouting/projects/list-filters'
export const dynamic='force-dynamic'
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
export async function GET(request:Request){
 const user=(await auth())?.user
 if(!user?.id||!canViewReports(user))return json({error:'Sign in with scouting access.'},401)
 if(request.headers.get('x-project-account')!==user.id)return json({error:'Your account changed. Refresh this page.'},409)
 try{return json({projects:await listProjects(user.id),local:localProjectStorage()})}catch{return json({error:'Could not load projects. Please retry.'},503)}
}
export async function POST(request:Request){
 const user=(await auth())?.user
 if(!user?.id||!canViewReports(user))return json({error:'Sign in with scouting access.'},401)
 if(!hasAdminRequestOrigin(request))return json({error:'Invalid request origin.'},403)
 if(request.headers.get('x-project-account')!==user.id)return json({error:'Your account changed. Refresh this page.'},409)
 let body
 try{const raw=await request.text();if(raw.length>20000)return json({error:'Request is too large.'},413);body=JSON.parse(raw);if(!body||typeof body!=='object')throw Error('Invalid request.')}catch{return json({error:'Invalid request.'},400)}
 try{
  if(body.action==='share'||body.action==='revoke'){
   if(!user.isOperator)return json({error:'Administrator access required.'},403)
   await changeProjectShare(user.id,body)
   return json({projects:await listProjects(user.id),local:false})
  }
  if(body.action==='preview'||body.action==='results'){
   const definition=body.action==='preview'?parseDefinition(body.definition):(await listProjects(user.id)).find(p=>p.id===body.id)
   if(!definition)throw new ProjectError('Project not found.',404)
   if(body.status&& !Object.hasOwn(progressLabels,body.status))throw new ProjectError('Invalid scouting status.')
   const page=Number.isSafeInteger(body.page)&&body.page>0?Math.min(body.page,100000):1
   return json(await loadProjectResults(pgPool(),definition,page,(body.status||'') as ProjectStatus|'',parseListFilters(body.filters)))
  }
  return json({projects:await mutateProjects(user.id,parseMutation(body)),local:localProjectStorage()})
 }catch(e){return json({error:e instanceof ProjectError?e.message:'Could not load or save this project. Your rules are still in the editor; please retry.'},e instanceof ProjectError?e.status:503)}
}
