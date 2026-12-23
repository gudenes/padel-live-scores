import {invalidateIntelligence} from '@/lib/scouting/intelligence/cache'
import {canScout,canViewReports,canWriteSession} from '@/lib/scouting-permissions'
import {auth} from '@/lib/auth'
import {verifyScoutingProof} from '@/lib/scouting-extension-auth'
import {serviceClient} from '@/lib/supabase'
import {historyJson} from '@/lib/scouting/history'
import {validateVideoState,videoSummary} from '../../../../extensions/scouting-video-overlay/server-model.mjs'
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export async function canonicalRoster(id:string){
 const db=serviceClient(),row=await db.from('matches').select('id,pair1_player1_id,pair1_player2_id,pair2_player1_id,pair2_player2_id').eq('id',id).maybeSingle()
 if(row.error)throw Error('Match data unavailable.')
 if(!row.data)return null
 const ids=[row.data.pair1_player1_id,row.data.pair1_player2_id,row.data.pair2_player1_id,row.data.pair2_player2_id]
 if(ids.some(x=>!x)||new Set(ids).size!==4)throw Error('Four confirmed players are required.')
 const people=await db.from('players').select('id,name').in('id',ids)
 if(people.error||people.data?.length!==4)throw Error('Player data unavailable.')
 return ids.map(id=>people.data!.find(p=>p.id===id)!)
}

export function videoScoutingApi({table,roster,metadata}:{table:string;roster:(id:string)=>Promise<any>;metadata?:(id:string)=>Promise<any>}){
async function GET(_req:Request,ctx:{params:Promise<{id:string}>}){
 const user=(await auth())?.user
 if(!canViewReports(user))return json({error:'Sign in with an account that has scouting access.'},401)
 const {id}=await ctx.params;if(!uuid.test(id))return json({error:'Invalid match.'},400)
 try{
  const result=await serviceClient().from(table).select('revision,write_id,document,score,stats,players,updated_at,assigned_scouter_user_id').eq('match_id',id).maybeSingle()
  if(result.error)throw Error('Video scouting storage is unavailable.')
  return json({session:result.data,canResume:!!user&&canScout(user)&&!!result.data&&canWriteSession(user,result.data),...(metadata?{match:await metadata(id)}:{}),features:['contact-observations-v1','match-setup-v2','smash-types-v1','var-review-v1','rally-touches-v1','point-tags-v2','soft-smash-v1','optional-server-v1','score-corrections-v1','quality-checkpoint-v1','scouting-mode-v1']})
 }catch(e){return json({error:e instanceof Error?e.message:'Scouting unavailable.'},503)}
}
async function POST(req:Request,ctx:{params:Promise<{id:string}>}){
 const user=(await auth())?.user;if(!user || !canScout(user))return json({error:'Sign in with an account that has scouting access.'},401)
 const url=new URL(req.url)
 if(req.headers.get('origin')!==`${url.protocol}//${req.headers.get('host')??url.host}`&&!verifyScoutingProof(req.headers.get('x-scouting-authorization'),user.id,req.headers.get('origin')))return json({error:'Invalid origin or expired extension connection. Sign in again; your local copy is retained.'},403)
 const {id}=await ctx.params;if(!uuid.test(id))return json({error:'Invalid match.'},400)
 let body,document
 try{
  const text=await req.text();if(text.length>1500000)return json({error:'Session is too large.'},413)
  body=JSON.parse(text);document=validateVideoState(body.document)
  if(!Number.isInteger(body.revision)||body.revision<0||!uuid.test(body.writeId??''))throw Error('Invalid save revision.')
 }catch(e){return json({error:e instanceof Error?e.message:'Invalid request.'},400)}
 try{
  const db=serviceClient(),old=await db.from(table).select('*').eq('match_id',id).maybeSingle()
  if(old.error)throw Error('Video scouting storage is unavailable.')
  if(!canWriteSession(user,old.data))return json({error:'This session belongs to another scouter. Ask an administrator to assign it to you. Your local copy is retained.'},403)
  if(old.data && (old.data.document?.captureMode==='standalone') !== (document.captureMode==='standalone') && !(body.transferToWeb===true&&document.captureMode==='standalone'))return json({error:'This match uses a different scouting mode. Open the existing session instead.'},409)
  // A pre-contact client can read a newer session and silently strip its observations.
  const annotated = new Set((old.data?.document?.rallies??[]).filter((r:any)=>r.observations).map((r:any)=>r.id))
  if(annotated.size&&document.rallies.some((r:any)=>annotated.has(r.id)&&!r.observations)){
   return json({error:'This scout contains contact details. Update Scout or reload the web panel before saving.'},409)
  }
  // Older extension clients omit report-only corrections; a normal save must not erase them.
  if(document.setup.suppressedBreaks===undefined&&old.data?.document?.setup?.suppressedBreaks!==undefined){
   document=validateVideoState({...document,setup:{...document.setup,suppressedBreaks:old.data.document.setup.suppressedBreaks}})
  }
  // Retried requests after a lost response acknowledge the original save.
  if(old.data?.write_id===body.writeId){
   if(historyJson(old.data.document)!==historyJson(document))return json({error:'Save identifier was reused with different data.'},409)
   return json({revision:old.data.revision,score:old.data.score,savedAt:old.data.updated_at})
  }
  if((old.data?.revision??0)!==body.revision)return json({error:'This match was changed elsewhere. Your local copy is retained. Load the server copy before continuing.'},409)
  const players=old.data?.players??await roster(id);if(!players)return json({error:'Match not found.'},404)
  const summary=videoSummary(document),updatedAt=new Date().toISOString()
  const row={match_id:id,revision:body.revision+1,write_id:body.writeId,document,score:summary.score,stats:summary.stats,players,updated_by:user.email??'operator',updated_at:updatedAt,updated_by_user_id:user.id,assigned_scouter_user_id:old.data?.assigned_scouter_user_id??(old.data?null:user.id),...(!old.data?{creator_user_id:user.id}:{})}
  const saved=old.data?await db.from(table).update(row).eq('match_id',id).eq('revision',body.revision).select('revision').maybeSingle():await db.from(table).insert(row).select('revision').single()
  if(saved.error?.code==='42501')return json({error:'Access or assignment changed. Your local copy is retained.'},403)
  if(saved.error?.code==='23505'||!saved.error&&!saved.data)return json({error:'This match was changed elsewhere. Your local copy is retained.'},409)
  if(saved.error)throw Error('Could not save. Your local copy is retained.')
  invalidateIntelligence()
  return json({revision:saved.data!.revision,score:summary.score,savedAt:updatedAt})
 }catch(e){return json({error:e instanceof Error?e.message:'Could not save.'},503)}
}

return {GET,POST}
}
