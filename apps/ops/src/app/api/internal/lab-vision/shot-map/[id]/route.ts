import {auth} from '@/lib/auth';
import {canViewReports} from '@/lib/scouting-permissions';
import {pgPool} from '@/lib/db';
import {videoUuid} from '@/lib/scouting/match-video';
import {shotMapInput,trackingChunkReader} from '@/lib/lab-vision/prepare-shot-map';
import {buildShotMap,currentPublishedShotMap,shotMapRevision} from '@/lib/lab-vision/shot-map-publication';
import type {ShotMapData} from '@/lib/lab-vision/shot-map';

export const runtime='nodejs';
const cache=new Map<string,{at:number;data:ShotMapData}>();
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const user=(await auth())?.user;
 if(!user?.id||!canViewReports(user))return json({error:'Sign in to review this match.'},401);
 const {id}=await params,url=new URL(req.url),match=url.searchParams.get('match'),kind=url.searchParams.get('kind')??'canonical';
 if(!videoUuid.test(id)||!match||!videoUuid.test(match)||!['canonical','manual'].includes(kind))return json({error:'Invalid analysis or match.'},400);
 try{
  const db=pgPool();
  const j=(await db.query("select j.id,j.video_id,j.setup,j.result,j.updated_at,v.calibration_setup from lab_vision_jobs j join match_video_uploads v on v.id=j.video_id where j.id=$1 and v.match_id=$2 and v.match_kind=$3 and j.status='complete' and v.status='ready'",[id,match,kind])).rows[0];
  const viewer=j?.result?.viewer,manifest=viewer?.manifest;
  if(!manifest||!viewer.prefix)return json({error:'Published tracking is not available for this analysis.'},404);
  if(!Number.isInteger(manifest.chunks)||manifest.chunks<1||manifest.chunks>1440)return json({error:'Unsupported tracking package.'},409);
  const input=await shotMapInput(j,match,kind,db);
  if(!input)return json({error:'Saved video scouting is needed to locate shots.'},409);
  // Resolve current inputs after auth and resource binding before trusting any saved map.
  const published=currentPublishedShotMap(j.result?.shotMap,input);
  if(published)return json(published);
  const revision=shotMapRevision(input),cached=cache.get(revision);
  if(cached&&Date.now()-cached.at<60000)return json(cached.data);
  const {data,complete}=await buildShotMap(input,trackingChunkReader(input.prefix,req.signal),req.signal);
  if(complete){cache.set(revision,{at:Date.now(),data});while(cache.size>16)cache.delete(cache.keys().next().value!);}
  return json(data);
 }catch(error){if(process.env.NODE_ENV==='development')console.error('Shot map request:',error instanceof Error?error.message:'Unknown failure');return json({error:'Shot locations could not load. Check the saved scouting and published tracking, then retry.'},503);}
}
