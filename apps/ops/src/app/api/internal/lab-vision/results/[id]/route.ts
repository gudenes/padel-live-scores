import {movementVersion,publishedPart} from '@/lib/lab-vision/movement-publication'
import {localViewerPreview} from '@/lib/lab-vision/local-viewer-preview';
import {reviewUpload,anchorAlignment,savedScout} from '@/lib/lab-vision/prepare-review'
import {auth} from '@/lib/auth'
import {canViewReports} from '@/lib/scouting-permissions'
import {pgPool} from '@/lib/db'
import {videoUuid} from '@/lib/scouting/match-video'
import {jobJson as json} from '@/lib/lab-vision-jobs'
export const runtime='nodejs'
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const user=(await auth())?.user;if(!user?.id||!canViewReports(user))return json({error:'Sign in to review this match.'},401)
 const {id}=await params,url=new URL(req.url),kind=url.searchParams.get('kind')??'canonical',video=url.searchParams.get('video');
 if(!videoUuid.test(id)||!['canonical','manual'].includes(kind)||(video&&!videoUuid.test(video)))return json({error:'Invalid match or video.'},400)
 const db=pgPool(),v=await reviewUpload(id,kind,video,db);
 if(!v)return json({result:null,videoId:null})
 // A later short sample must not replace a completed full analysis of this video.
 const j=(await db.query("select id,video_id,setup,result,updated_at from lab_vision_jobs where video_id=$1 and status='complete' and result->'viewer' is not null order by (setup->>'analysisSeconds')::numeric desc,updated_at desc limit 1",[v.id])).rows[0];
 if(!j)return json({result:null,videoId:v.id})
 const preview=await localViewerPreview(j.id,j.result.viewer.prefix);
 const part=url.searchParams.get('movement')
 const version=kind==='canonical'&&v.source_clock&&!preview&&v.scout_revision!=null&&j.result.viewer.manifest?.movement?.version===1
   ?movementVersion(j,v.scout_revision):null
 if(part!==null){
   if(!version||url.searchParams.get('version')!==version||!/^(overview|player-[0-3])$/.test(part))return json({error:'Movement report unavailable.'},404)
   try{
     const bytes=await publishedPart(j.id,version,part)
     if(!bytes)return json({error:'Movement report unavailable.'},404)
     return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'application/json','Content-Encoding':'gzip','Cache-Control':'private, no-store'}})
   }catch{
     console.warn('Movement publication unavailable for analysis',j.id)
     return json({error:'Movement report unavailable.'},503)
   }
 }
 const movementReport=version?{revision:v.scout_revision,url:`/api/internal/lab-vision/results/${id}?kind=canonical&video=${v.id}&version=${version}`}:undefined
 const manifest={...(preview?.manifest??j.result.viewer.manifest)};const setup=v.calibration_setup??j.setup;
 if(setup?.scoutingAnchor){try{const alignment=anchorAlignment(setup,await savedScout(id,kind,db));if(alignment)manifest.scoutingAlignment=alignment}catch{/* Changed scouting requires a new anchor; do not guess. */}}
 const reviewed=(await db.query('select payload from lab_vision_annotation_alignments where job_id=$1',[j.id])).rows[0]?.payload;
 if(!manifest.scoutingAlignment?.segments?.length&&reviewed&&reviewed.method!=='user-first-scouted-point'&&Number.isFinite(reviewed.offset))manifest.scoutingAlignment={version:1,offsetSeconds:reviewed.offset,method:'reviewed-shot-alignment'};
 if(v.source_clock)manifest.scoutingAlignment={version:1,offsetSeconds:0,method:'source-video-seconds'}
 return json({videoId:v.id,result:{id:j.id,videoId:v.id,movementReport,updatedAt:preview?String(j.updated_at)+':preview:'+preview.revision:j.updated_at,manifest,assetBase:`/api/internal/lab-vision/assets/${j.id}/`}})
}
