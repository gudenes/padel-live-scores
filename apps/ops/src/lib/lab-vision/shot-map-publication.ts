import {createHash} from 'node:crypto';
import {shotSeeds,shotChunks,mapShots,SHOT_MAP_VERSION,type ShotInput,type ShotMapData} from './shot-map';
import type {TrackRow} from '../scouting/movement-series';

export type ShotMapInput=ShotInput&{matchId:string;prefix:string};
export type ShotMapPublication={status:'ready';data:ShotMapData}|{status:'scouting_unavailable'|'tracking_unavailable'|'preparation_failed'};
function canonical(value:any):any{
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
 return value;
}
/** Hash the actual inputs, not job.updated_at (publishing itself changes that timestamp). */
export function shotMapRevision(input:ShotMapInput){
 return createHash('sha256').update(JSON.stringify(canonical([SHOT_MAP_VERSION,input.jobId,input.videoId,input.matchId,input.prefix,input.manifest,input.source,input.annotations,input.alignment]))).digest('hex');
}
export function currentPublishedShotMap(publication:ShotMapPublication|undefined,input:ShotMapInput){
 const data=publication?.status==='ready'?publication.data:null;
 return data?.version===1&&data.jobId===input.jobId&&data.videoId===input.videoId&&data.matchId===input.matchId&&data.revision===shotMapRevision(input)?data:null;
}
/** Both publishing and legacy read-through use the same mapping and exclusion rules. */
export async function buildShotMap(input:ShotMapInput,readChunk:(index:number)=>Promise<TrackRow[]>,signal?:AbortSignal){
 const {manifest}=input;
 if(!Number.isInteger(manifest.chunks)||manifest.chunks<1||manifest.chunks>1440)throw Error('Unsupported tracking package.');
 const seeds=shotSeeds(input),required=shotChunks(seeds,manifest),rows:TrackRow[]=[],unavailable:number[]=[];
 for(let offset=0;offset<required.length;offset+=3){
  signal?.throwIfAborted();
  await Promise.all(required.slice(offset,offset+3).map(async i=>{
   try{rows.push(...await readChunk(i));}catch{signal?.throwIfAborted();unavailable.push(i);}
  }));
 }
 const data:ShotMapData={version:1,jobId:input.jobId,videoId:input.videoId,matchId:input.matchId,revision:shotMapRevision(input),partial:manifest.partial,start:manifest.start,end:manifest.end,alignmentMethod:input.alignment?.method??null,events:mapShots(seeds,rows,manifest,unavailable)};
 return {data,complete:unavailable.length===0};
}
