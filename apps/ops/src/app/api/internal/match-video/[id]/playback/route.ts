import {auth} from '@/lib/auth'
import {canViewReports} from '@/lib/scouting-permissions'
import {pgPool} from '@/lib/db'
import {streamMatchVideo,playbackError as error} from '@/lib/match-video-playback'
import {videoUuid} from '@/lib/scouting/match-video'

export const runtime='nodejs'
type Context={params:Promise<{id:string}>}
async function serve(req:Request,ctx:Context,head=false){
 const user=(await auth())?.user
 if(!user?.id||!canViewReports(user))return error(401,'Sign in to review this match.')
 const {id}=await ctx.params,url=new URL(req.url),kind=url.searchParams.get('kind')??'canonical',video=url.searchParams.get('video')??''
 if(!videoUuid.test(id)||!videoUuid.test(video)||!['canonical','manual'].includes(kind))return error(400,'Invalid video.')
 try{
  // Match and upload IDs bind the URL to an immutable ready object; no caller-supplied storage keys.
  const {rows}=await pgPool().query("select id,object_key,byte_size,file_name from public.match_video_uploads where id=$1 and match_id=$2 and match_kind=$3 and status='ready'",[video,id,kind])
  const row=rows[0];if(!row)return error(404,'Video not found.')
  return await streamMatchVideo(req,row,head)
 }catch{return error(503,'Video is temporarily unavailable. Please retry.')}
}
export async function GET(req:Request,ctx:Context){return serve(req,ctx)}
export async function HEAD(req:Request,ctx:Context){return serve(req,ctx,true)}
