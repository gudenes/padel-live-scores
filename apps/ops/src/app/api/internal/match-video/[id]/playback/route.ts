import {GetObjectCommand} from '@aws-sdk/client-s3'
import {auth} from '@/lib/auth'
import {canViewReports} from '@/lib/scouting-permissions'
import {pgPool} from '@/lib/db'
import {videoStorage} from '@/lib/match-video-storage'
import {videoUuid} from '@/lib/scouting/match-video'

export const runtime='nodejs'
type Context={params:Promise<{id:string}>}
const headers={'Cache-Control':'private, no-store','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'}
const error=(status:number,message:string)=>Response.json({error:message},{status,headers})

// Cap range responses so long videos never require buffering or a long-lived request.
const CHUNK=8*1024*1024
function range(header:string,size:number){
 const match=/^bytes=(\d*)-(\d*)$/.exec(header)
 if(!match||(!match[1]&&!match[2]))return null
 let start:number,end:number
 if(!match[1]){
  const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return null
  start=Math.max(0,size-suffix);end=size-1
 }else{
  start=Number(match[1]);end=match[2]?Number(match[2]):size-1
 }
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||start>end)return null
 return {start,end:Math.min(end,size-1,start+CHUNK-1)}
}

async function serve(req:Request,ctx:Context,head=false){
 const user=(await auth())?.user
 if(!user?.id||!canViewReports(user))return error(401,'Sign in to review this match.')
 const {id}=await ctx.params,url=new URL(req.url),kind=url.searchParams.get('kind')??'canonical',video=url.searchParams.get('video')??''
 if(!videoUuid.test(id)||!videoUuid.test(video)||!['canonical','manual'].includes(kind))return error(400,'Invalid video.')
 try{
  // Match and upload IDs bind the URL to an immutable ready object; no caller-supplied storage keys.
  const {rows}=await pgPool().query("select object_key,byte_size,file_name from public.match_video_uploads where id=$1 and match_id=$2 and match_kind=$3 and status='ready'",[video,id,kind])
  const row=rows[0];if(!row)return error(404,'Video not found.')
  const size=Number(row.byte_size)
  if(!Number.isSafeInteger(size)||size<=0)return error(503,'Video is unavailable.')
  const base={...headers,'Content-Type':/\.webm$/i.test(row.file_name)?'video/webm':'video/mp4'}
  if(head)return new Response(null,{headers:{...base,'Content-Length':String(size)}})
  // If-Range is intentionally treated as a validator mismatch: return the full representation.
  const requested=req.headers.has('if-range')?null:req.headers.get('range')
  const part=requested?range(requested,size):null
  if(requested&&!part)return new Response(null,{status:416,headers:{...base,'Content-Range':`bytes */${size}`}})
  const {client,Bucket}=videoStorage()
  const result=await client.send(new GetObjectCommand({Bucket,Key:row.object_key,...(part?{Range:`bytes=${part.start}-${part.end}`}:{})}),{abortSignal:req.signal})
  const length=part?part.end-part.start+1:size
  if(!result.Body||result.ContentLength!==length){await result.Body?.transformToWebStream().cancel();throw Error('Incomplete video response')}
  return new Response(result.Body.transformToWebStream(),{status:part?206:200,headers:{...base,'Content-Length':String(length),...(part?{'Content-Range':`bytes ${part.start}-${part.end}/${size}`}:{})}})
 }catch{return error(503,'Video is temporarily unavailable. Please retry.')}
}
export async function GET(req:Request,ctx:Context){return serve(req,ctx)}
export async function HEAD(req:Request,ctx:Context){return serve(req,ctx,true)}
