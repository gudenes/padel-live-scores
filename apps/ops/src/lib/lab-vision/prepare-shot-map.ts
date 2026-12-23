import {anchorAlignment,savedScout} from './prepare-review';
import {uploadAlignment,validScoutingAlignment,type ScoutingAlignment} from '../scouting/scouting-alignment';
import {videoStorage} from '@/lib/match-video-storage';
import {GetObjectCommand} from '@aws-sdk/client-s3';
import {buildShotMap,type ShotMapInput,type ShotMapPublication} from './shot-map-publication';

/** Read-only preparation shared by job completion and existing published matches. */
export async function shotMapInput(j:any,match:string,kind:string,db:any):Promise<ShotMapInput|null>{
 const viewer=j.result?.viewer,manifest=viewer?.manifest;
 if(!manifest||!viewer.prefix)return null;
  // Current saved scouting wins; old imported projects are a fallback only.
  const source=await savedScout(match,kind,db)??(await db.query('select source from lab_vision_annotation_projects where match_id=$1',[match])).rows[0]?.source;
  if(!source)return null;
  const annotations=(await db.query('select payload from lab_vision_annotations where job_id=$1 order by created_at,id',[j.id])).rows.map((r:{payload:unknown})=>r.payload);
  const reviewed=(await db.query('select payload from lab_vision_annotation_alignments where job_id=$1',[j.id])).rows[0]?.payload;
  return resolveShotMapInput(j,match,source,annotations,reviewed);
}

// Batch profile queries and individual match reports must check the same publication revision.
export function resolveShotMapInput(j:any,match:string,source:any,annotations:unknown[],reviewed:any):ShotMapInput|null{
 const viewer=j.result?.viewer,manifest=viewer?.manifest;
 if(!manifest||!viewer.prefix||!source)return null;
  let alignment:ScoutingAlignment|null=validScoutingAlignment(manifest.scoutingAlignment)?manifest.scoutingAlignment:null;
  const setup=j.calibration_setup??j.setup;
  if(!alignment?.segments?.length&&setup?.scoutingAnchor){try{alignment=anchorAlignment(setup,source);}catch{alignment=null;}}
  if(!alignment?.segments?.length&&reviewed?.method!=='user-first-scouted-point'&&Number.isFinite(reviewed?.offset))alignment={version:1,offsetSeconds:reviewed.offset,method:'reviewed-shot-alignment'};
 return {jobId:j.id,videoId:j.video_id,matchId:match,prefix:viewer.prefix,manifest,source,annotations,alignment:uploadAlignment(j.video_id,source)??alignment};
}
export function trackingChunkReader(prefix:string,signal:AbortSignal){
 const {client,Bucket}=videoStorage();
 return async(index:number)=>{
  const response=await client.send(new GetObjectCommand({Bucket,Key:prefix+String(index).padStart(3,'0')+'.json'}),{abortSignal:signal});
  if((response.ContentLength??0)>24*1024*1024)throw Error('Oversize tracking file');
  const chunk=JSON.parse(await response.Body!.transformToString());
  if(!Array.isArray(chunk.rows))throw Error('Invalid tracking file');
  return chunk.rows;
 };
}
/** An optional derived artifact must never discard successfully processed tracking. */
export async function preparePublishedShotMap(job:any,viewer:any,db:any):Promise<ShotMapPublication>{
 if(!viewer)return {status:'tracking_unavailable'};
 try{
  const video=(await db.query('select match_id,match_kind,calibration_setup from match_video_uploads where id=$1',[job.video_id])).rows[0];
  if(!video)throw Error('Video unavailable');
  const input=await shotMapInput({...job,calibration_setup:video.calibration_setup,result:{viewer}},video.match_id,video.match_kind,db);
  if(!input)return {status:'scouting_unavailable'};
  // Stay within the worker lease; incomplete reads are retried on demand, never saved as final exclusions.
  const signal=AbortSignal.timeout(45000);
  const built=await buildShotMap(input,trackingChunkReader(input.prefix,signal),signal);
  return built.complete?{status:'ready',data:built.data}:{status:'preparation_failed'};
 }catch{return {status:'preparation_failed'};}
}
