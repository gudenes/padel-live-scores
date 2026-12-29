import type {AnalysisResult} from './use-analysis-result';

/** Read published data only. Missing analysis is different from a failed download. */
export async function fullMatchVisionData(matchId:string,manual:boolean,analysis:AnalysisResult|null,onProgress:(message:string)=>void=()=>{}) {
 if(!analysis)return {status:'unavailable',reason:'No published analysis for the selected match video.',trackingRows:[],trackingChunks:[],movementChunks:[],shotMap:null};
 const first=Math.floor(analysis.manifest.start/60),last=Math.ceil(analysis.manifest.end/60);
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last<=first||last>1440)throw Error('Invalid analysis interval. Please retry the export.');
 const trackingRows:unknown[]=[],trackingChunks:unknown[]=[],movementChunks:unknown[]=[];
 async function read(file:string){
  const response=await fetch(analysis!.assetBase+file,{cache:'no-store'});
  if(!response.ok)throw Error(`Could not export ${file}. Please retry; no partial file was downloaded.`);
  return response.json();
 }
 for(let i=first;i<last;i++){
  onProgress(`Including computer vision data · ${i-first+1}/${last-first} sections…`);
  const file=String(i).padStart(3,'0')+'.json',chunk=await read(file);
  if(!Array.isArray(chunk?.rows))throw Error(`Invalid tracking section ${file}.`);
  const {rows,...metadata}=chunk;
  trackingChunks.push({file,...metadata});
  for(const row of rows)trackingRows.push(row);
  if(analysis.manifest.movement){
   const movement=await read('movement-'+file);
   if(!movement?.data||!movement?.motion)throw Error(`Invalid movement section ${file}.`);
   movementChunks.push({file:'movement-'+file,...movement});
  }
 }
 onProgress('Including shot locations and review status…');
 const response=await fetch(`/api/internal/lab-vision/shot-map/${encodeURIComponent(analysis.id)}?match=${encodeURIComponent(matchId)}&kind=${manual?'manual':'canonical'}`,{cache:'no-store'});
 const shotMap=await response.json();
 // This endpoint explicitly reports absent scouting as 409. Other failures must not look complete.
 if(!response.ok && !(response.status===409&&shotMap.error==='Saved video scouting is needed to locate shots.'))throw Error('Could not export shot mapping. Please retry.');
 if(response.ok&&(!Array.isArray(shotMap.events)||shotMap.events.some((event:{reason?:string})=>event.reason==='tracking_file_unavailable')))throw Error('Shot mapping is incomplete. Please retry.');
 return {status:'available',trackingRows,trackingChunks,movementChunks,shotMap:response.ok?shotMap:{status:'unavailable',reason:shotMap.error}};
}

export const fullExportDefinitions={
 performance:'playerPerformance.metricsByScope has one row per player for all and each set. Pair and match numbers repeat for context. Shot mix uses complete rallies including valid serves. Percentages use 0–100. A null means unavailable. Credited setup assists count saved direct-winner tags, independently of the selected scoring method.',
 scope:'Entire saved match and all published analysis sections for the latest ready video; independent of selected set. Not unpublished local worker files or other video versions.',
 csv:'Rows use JSON Pointer paths. Arrays have one row per item, in order. value_json preserves every nested field and its JSON type. Empty arrays/objects and null are explicit. Do not count duplicate summary views as additional events.',
 joins:'Join scouting event/rally IDs to shotMap.events.rallyId; player IDs to manifest.players.id; player keys to tracking rows and movement samples. Indices are zero-based.',
 time:'Tracking source_s and shot-map time are source-video seconds. Use manifest.scoutingAlignment for scouting timestamps; do not assume broadcast and source-video timestamps are equal.',
 coordinates:'court_m and courtM are metres on a 10×20 m court; y=0 is far glass, y=20 near glass. normalizedM is player-relative, y=0 own back glass. Preserve calibration and segment IDs.',
 quality:'Computer vision is estimated. Preserve coverage, partial, position_source, visibility, confidence, timing, exclusion reasons and segment boundaries. Missing data is not zero; provisional shots are not verified contacts.',
};

/** A heterogeneous match cannot fit a point-only table without losing frame/shot data. */
export function completeMatchCsvParts(payload:object):string[]{
 const parts=['section,path,record_index,record_type,value_json\r\n'];
 const cell=(value:string)=>'"'+value.replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
 const type=(value:unknown)=>value===null?'null':Array.isArray(value)?'array':typeof value;
 const pointer=(key:string)=>key.replaceAll('~','~0').replaceAll('/','~1');
 function row(section:string,path:string,index:string,value:unknown){parts.push([section,path,index,type(value)].map(cell).concat('"'+(JSON.stringify(value)??'null').replaceAll('"','""')+'"').join(',')+'\r\n');}
 function visit(value:unknown,path:string,section:string){
  if(Array.isArray(value)&&value.length){value.forEach((item,index)=>row(section,path+'/'+index,String(index),item));}
  else if(value!==null&&typeof value==='object'&&Object.keys(value).length){for(const [key,item] of Object.entries(value))if(item!==undefined)visit(item,path+'/'+pointer(key),section||key);}
  else row(section,path,'',value);
 }
 visit(payload,'','');return parts;
}
