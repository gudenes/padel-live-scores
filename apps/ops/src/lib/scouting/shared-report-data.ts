import 'server-only'
import {GetObjectCommand} from '@aws-sdk/client-s3'
import {videoStorage,videoStorageReady} from '@/lib/match-video-storage'
import {streamMatchVideo} from '@/lib/match-video-playback'
import {viewerFile,viewerChunk} from '@/lib/lab-vision-results'
import {anchorAlignment,savedScout} from '@/lib/lab-vision/prepare-review'
import {shotMapInput,trackingChunkReader} from '@/lib/lab-vision/prepare-shot-map'
import {buildShotMap,currentPublishedShotMap,shotMapRevision} from '@/lib/lab-vision/shot-map-publication'
import type {ShotMapData} from '@/lib/lab-vision/shot-map'
import {videoUuid} from './match-video'
import {sharedReportAccess,sharedDataHeaders,sharedDataJson as json} from './shared-report-access'

type Context={params:Promise<{token:string;resource:string[]}>}
type Access=Extract<Awaited<ReturnType<typeof sharedReportAccess>>,{matchId:string}>
const shotMaps=new Map<string,{at:number;data:ShotMapData}>()

async function video(req:Request,a:Access,playback:boolean,head:boolean){
 const id=new URL(req.url).searchParams.get('video')
 if((playback&&!id)||(id&&!videoUuid.test(id)))return json({error:'Invalid video.'},400)
 if(!videoStorageReady())return playback?json({error:'Video is temporarily unavailable.'},503):json({configured:false,canUpload:false,video:null})
 const {rows}=await a.db.query("select id,file_name,byte_size,duration_seconds,broadcast_offset,object_key from public.match_video_uploads where match_id=$1 and match_kind=$2 and status='ready' and ($3::uuid is null or id=$3::uuid) order by completed_at desc limit 1",[a.matchId,a.kind,id])
 const row=rows[0]
 if(playback)return row?streamMatchVideo(req,row,head):json({error:'Video not found.'},404)
 // Keep playback behind the visitor session; copied URLs expire/revoke with the report.
 return json({configured:true,canUpload:false,video:row?{id:row.id,name:row.file_name,size:Number(row.byte_size),duration:row.duration_seconds,offset:row.broadcast_offset,url:`${a.base}/video/playback?video=${row.id}`,expiresAt:a.expiresAt}:null})
}

async function analysis(req:Request,a:Access){
 const id=new URL(req.url).searchParams.get('video')
 if(id&&!videoUuid.test(id))return json({error:'Invalid video.'},400)
 const v=(await a.db.query("select id,calibration_setup from public.match_video_uploads where match_id=$1 and match_kind=$2 and status='ready' and ($3::uuid is null or id=$3::uuid) order by completed_at desc limit 1",[a.matchId,a.kind,id])).rows[0]
 if(!v)return json({result:null,videoId:null})
 const j=(await a.db.query("select id,setup,result,updated_at from lab_vision_jobs where video_id=$1 and status='complete' and result->'viewer' is not null order by (setup->>'analysisSeconds')::numeric desc,updated_at desc limit 1",[v.id])).rows[0]
 if(!j?.result?.viewer?.manifest)return json({result:null,videoId:v.id})
 const manifest={...j.result.viewer.manifest},setup=v.calibration_setup??j.setup
 if(setup?.scoutingAnchor){try{const alignment=anchorAlignment(setup,await savedScout(a.matchId,a.kind,a.db));if(alignment)manifest.scoutingAlignment=alignment}catch{/* Never guess after scouting has changed. */}}
 const reviewed=(await a.db.query('select payload from lab_vision_annotation_alignments where job_id=$1',[j.id])).rows[0]?.payload
 if(!manifest.scoutingAlignment?.segments?.length&&reviewed&&reviewed.method!=='user-first-scouted-point'&&Number.isFinite(reviewed.offset))manifest.scoutingAlignment={version:1,offsetSeconds:reviewed.offset,method:'reviewed-shot-alignment'}
 return json({videoId:v.id,result:{id:j.id,videoId:v.id,updatedAt:j.updated_at,manifest,assetBase:`${a.base}/assets/${j.id}/`}})
}

async function analysisJob(a:Access,id:string){
 return (await a.db.query("select j.id,j.video_id,j.setup,j.result,j.updated_at,v.calibration_setup from lab_vision_jobs j join match_video_uploads v on v.id=j.video_id where j.id=$1 and v.match_id=$2 and v.match_kind=$3 and j.status='complete' and v.status='ready'",[id,a.matchId,a.kind])).rows[0]
}

async function asset(req:Request,a:Access,id:string,file:string){
 if(!videoUuid.test(id)||!viewerFile.test(file))return json({error:'Invalid asset.'},400)
 const j=await analysisJob(a,id),viewer=j?.result?.viewer,manifest=viewer?.manifest
 if(!manifest||!viewer.prefix)return json({error:'Analysis not available.'},404)
 if(file==='manifest.json')return json(manifest)
 const chunks=file.startsWith('movement-')?manifest.movement?.chunks:manifest.chunks
 if(!Number.isInteger(chunks)||chunks<1||chunks>1440||viewerChunk(file)>=chunks)return json({error:'Analysis not available.'},404)
 const {client,Bucket}=videoStorage()
 const result=await client.send(new GetObjectCommand({Bucket,Key:viewer.prefix+file}),{abortSignal:req.signal})
 if(!result.Body)return json({error:'Analysis asset unavailable.'},503)
 if((result.ContentLength??0)>24*1024*1024){await result.Body.transformToWebStream().cancel();return json({error:'Analysis asset unavailable.'},503)}
 return new Response(result.Body.transformToWebStream(),{headers:{...sharedDataHeaders,'Content-Type':'application/json'}})
}

async function shotMap(req:Request,a:Access,id:string){
 if(!videoUuid.test(id))return json({error:'Invalid analysis.'},400)
 const j=await analysisJob(a,id),viewer=j?.result?.viewer,manifest=viewer?.manifest
 if(!manifest||!viewer.prefix)return json({error:'Published tracking is not available for this analysis.'},404)
 if(!Number.isInteger(manifest.chunks)||manifest.chunks<1||manifest.chunks>1440)return json({error:'Unsupported tracking package.'},409)
 const input=await shotMapInput(j,a.matchId,a.kind,a.db)
 if(!input)return json({error:'Saved video scouting is needed to locate shots.'},409)
 const published=currentPublishedShotMap(j.result?.shotMap,input)
 if(published)return json(published)
 // Authorization and exact match binding always precede the bounded derived-data cache.
 const revision=shotMapRevision(input),cached=shotMaps.get(revision)
 if(cached&&Date.now()-cached.at<60000)return json(cached.data)
 const {data,complete}=await buildShotMap(input,trackingChunkReader(input.prefix,req.signal),req.signal)
 if(complete){shotMaps.set(revision,{at:Date.now(),data});while(shotMaps.size>16)shotMaps.delete(shotMaps.keys().next().value!)}
 return json(data)
}

async function notes(a:Access){
 const column=a.kind==='manual'?'manual_match_id':'canonical_match_id'
 const {rows}=await a.db.query(`select id,author_name,video_url,video_seconds,tag,note,created_at from public.scouting_review_notes where ${column}=$1 order by created_at,id`,[a.matchId])
 return json({notes:rows})
}

async function serve(req:Request,context:Context,head=false){
 try{
  const {token,resource}=await context.params
  const a=await sharedReportAccess(req,token)
  if(a.error)return a.error
  const path=resource.join('/')
  if(head&&path!=='video/playback')return new Response(null,{status:405,headers:{...sharedDataHeaders,Allow:'GET'}})
  if(path==='video'||path==='video/playback')return await video(req,a,path==='video/playback',head)
  if(path==='analysis')return await analysis(req,a)
  if(resource.length===3&&resource[0]==='assets')return await asset(req,a,resource[1],resource[2])
  if(resource.length===2&&resource[0]==='shot-map')return await shotMap(req,a,resource[1])
  if(path==='notes')return await notes(a)
  return json({error:'Resource not found.'},404)
 }catch{return json({error:'Match details are temporarily unavailable. Please retry.'},503)}
}

export const GET=(req:Request,context:Context)=>serve(req,context)
export const HEAD=(req:Request,context:Context)=>serve(req,context,true)
