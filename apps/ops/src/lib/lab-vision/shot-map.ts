import {scoutToVideo,validScoutingAlignment,type ScoutingAlignment} from '../scouting/scouting-alignment';
import {scoutingDocument} from '../../../../../extensions/scouting-video-overlay/match.mjs';
import {replay,type ScoutDoc} from '../scouting/model';
import type {TrackRow} from '../scouting/movement-series';

export const SHOT_MAP_VERSION=1;
export type ShotManifest={start:number;end:number;duration:number;partial:boolean;chunks:number;coverage:number[][];players:{key:string;id:string|null;name:string;team:number}[]};
export type ShotEvent={rallyId:string;point:number;set:number;playerId:string;playerName:string;playerKey:string|null;outcome:'unforced'|'forced'|'winner'|'rally';touchIndex:number|null;rallyOutcome:string;shotType:string;candidateId:string;annotationId:string|null;time:number|null;timing:'verified'|'estimated'|'unavailable';status:'provisional'|'excluded';reason:string|null;expectedNear:boolean;courtM?:[number,number];normalizedM?:[number,number];segmentId?:number;bracket?:[number,number]};
export type ShotMapData={version:1;jobId:string;videoId:string;matchId:string;revision:string;partial:boolean;start:number;end:number;alignmentMethod:string|null;events:ShotEvent[]};
export type ShotInput={source:any;manifest:ShotManifest;annotations:any[];jobId:string;videoId:string;alignment:ScoutingAlignment|null};

/** y=0 is the player's own back glass; left/right is facing the net.
 * Camera calibration has y=0 at the FAR glass, y=20 at the NEAR glass. */
export function normalizeShotPosition([x,y]:number[]):[number,number]{return y>10?[x,20-y]:[10-x,y];}

/** Resolve deletions/rejections as well as approvals. Never revive superseded labels. */
export function activeContactAnnotations(records:any[]){
 const superseded=new Set(records.map(a=>a.supersedes).filter(Boolean));
 return records.filter(a=>a.id&&!superseded.has(a.id));
}

export function shotSeeds({source,manifest,annotations,jobId,videoId,alignment}:ShotInput):ShotEvent[]{
 if(!source?.matchId||!Array.isArray(source?.originalDocument?.rallies)||source.players?.length!==4)throw Error('Saved video scouting is required for shot locations.');
 const original=source.originalDocument;
 if(original.rallies.length>5000)throw Error('Scouting exceeds the supported match size.');
 const doc=scoutingDocument(original) as ScoutDoc;
 const active=activeContactAnnotations(annotations).filter(a=>a.jobId===jobId&&a.videoId===videoId&&a.matchId===source.matchId);
 const byCandidate=new Map<string,any[]>();
 for(const a of active){const list=byCandidate.get(a.candidateId)??[];list.push(a);byCandidate.set(a.candidateId,list);}
 const alignmentReady=alignment&&validScoutingAlignment(alignment),out:ShotEvent[]=[];
 for(const r of original.rallies){
  if(r.undone||!r.point)continue;
  const index=doc.events.findIndex(e=>e.id===r.id);if(index<0)continue;
  const before=replay({...doc,events:doc.events.slice(0,index)});
  const touches=Array.isArray(r.touches)?r.touches:[];
  const ending=['unforced','forced','winner'].includes(r.point.outcome);
  // Keep a missing ending contact in coverage, without assigning it to the preceding shot.
  const entries=touches.map((touch:any,k:number)=>({touch,k}));
  if(ending&&touches.at(-1)?.player!==r.point.player)entries.push({touch:null,k:-1});
  for(const {touch,k} of entries){
   const slot=touch?.player??r.point.player,player=source.players[slot];
   const final=ending&&(k===-1||k===touches.length-1&&slot===r.point.player);
   const exact=manifest.players.filter(p=>p.id&&p.id===player?.id);
   const identities=exact.length?exact:manifest.players.filter(p=>!p.id&&p.name===player?.name);
   const identity=identities.length===1?identities[0]:null;
   const tap=touch?.snapshot?.time;
   const candidateId=`scout:${source.matchId}:${r.id}:touch-${k}`;
   const matches=byCandidate.get(candidateId)??[],annotation=matches.length===1?matches[0]:null;
   const verified=annotation?.kind==='Shot contact'&&annotation.status==='verified'&&annotation.timingVerified===true&&annotation.timebase==='source-video-seconds'&&Number.isFinite(annotation.time);
   const time=verified?annotation.time:Number.isFinite(tap)&&alignmentReady?scoutToVideo(tap,0,alignment!):null;
   let reason:string|null=null;
   if(!player?.id||!identity||identity.team!==Math.floor(slot/2))reason='identity_unavailable';
   else if(!touch)reason='final_contact_unavailable';
   else if(matches.length>1)reason='conflicting_annotations';
   else if(annotation&&(annotation.status==='excluded'||annotation.quickDecision==='not_contact'))reason='contact_rejected';
   else if(annotation&&(annotation.playerId!==player.id||annotation.kind!=='Shot contact'))reason='annotation_identity_conflict';
   else if(annotation?.scoutSource&&(!Number.isFinite(tap)||Math.abs(annotation.scoutSource.time-tap)>.001))reason='scouting_changed';
   else if(time===null)reason=Number.isFinite(tap)?'alignment_required':'contact_time_unavailable';
   else if(time<manifest.start||time>manifest.end||time<0||time>manifest.duration)reason='outside_processed_window';
   const reviewedShot=annotation?.kind==='Shot contact'&&annotation.status!=='excluded'&&(annotation.status==='verified'||annotation.classificationReviewed)&&annotation.shot!=='Unknown'?annotation.shot:null;
   const smash=(r.attempts??[]).some((a:any)=>a.touchIndex===k&&a.player===slot);
   // The final legal stroke is still a rally contact when the opponent touches the post.
   const lastLegal=r.point.outcome==='net_post'&&k===touches.length-1&&slot===r.point.player;
   const shotType=String(reviewedShot??(final||lastLegal?r.point.shot:smash?'smash':'unknown')??'unknown').toLowerCase();
   out.push({rallyId:r.id,point:before.points+1,set:before.score.sets.length,playerId:player?.id??'unknown',playerName:player?.name??'Unknown player',playerKey:identity?.key??null,outcome:final?r.point.outcome:'rally',rallyOutcome:r.point.outcome,touchIndex:k<0?null:k,shotType,candidateId,annotationId:annotation?.id??null,time,timing:verified?'verified':time===null?'unavailable':'estimated',status:'excluded',reason,expectedNear:before.near===(slot<2?'a':'b')});
  }
 }
 // Preserve contact order without shifting reviewed timestamps.
 const conflicts=new Set<ShotEvent>();
 for(let i=1;i<out.length;i++){
  const a=out[i-1],b=out[i];
  if(a.rallyId!==b.rallyId||a.reason||b.reason||a.time===null||b.time===null||a.time<b.time)continue;
  if(a.timing==='estimated'||b.timing!=='estimated')conflicts.add(a);
  if(b.timing==='estimated'||a.timing!=='estimated')conflicts.add(b);
 }
 return out.map(e=>conflicts.has(e)?{...e,reason:'contact_sequence_conflict'}:e);
}

/** Only load the minute chunks containing the two possible 10 Hz neighbours. */
export function shotChunks(events:ShotEvent[],manifest:ShotManifest){
 const chunks=new Set<number>();
 for(const e of events)if(!e.reason&&e.time!==null)for(const t of [e.time-.11,e.time,e.time+.11]){const i=Math.floor(t/60);if(i>=0&&i<manifest.chunks)chunks.add(i);}
 return [...chunks].sort((a,b)=>a-b);
}

export function locateShot(rows:TrackRow[],time:number,key:string,manifest:ShotManifest){
 let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].source_s<time)lo=mid+1;else hi=mid;}
 const b=rows[lo],a=b?.source_s===time?b:rows[lo-1];
 if(!a||!b||b.source_s-a.source_s>.151)return {reason:'tracking_gap'};
 if(!a.overlay_visible||!b.overlay_visible||a.segment_id===null||a.segment_id!==b.segment_id||!manifest.coverage.some(c=>c[2]===a.segment_id&&time>=c[0]&&time<=c[1]))return {reason:'camera_cut_or_rejected_view'};
 const pa=a.players[key],pb=b.players[key];
 if(!pa||!pb||pa.position_source!=='observed'||pb.position_source!=='observed')return {reason:'missing_or_inferred_position'};
 const xy=pa.court_m,next=pb.court_m;
 if(!xy||!next||[xy,next].some(p=>p.length!==2||!p.every(Number.isFinite)))return {reason:'invalid_position'};
 if([xy,next].some(([x,y])=>x<0||x>10||y<0||y>20))return {reason:'outside_court'};
 if((xy[1]>10)!==(next[1]>10))return {reason:'end_or_identity_change'};
 const fraction=a===b?0:(time-a.source_s)/(b.source_s-a.source_s);
 const courtM:[number,number]=[xy[0]+(next[0]-xy[0])*fraction,xy[1]+(next[1]-xy[1])*fraction];
 return {reason:null,courtM,normalizedM:normalizeShotPosition(courtM),segmentId:a.segment_id,bracket:[a.source_s,b.source_s] as [number,number]};
}

export function mapShots(seeds:ShotEvent[],rows:TrackRow[],manifest:ShotManifest,unavailableChunks:number[]=[]):ShotEvent[]{
 const ordered=[...rows].filter(r=>Number.isFinite(r.source_s)).sort((a,b)=>a.source_s-b.source_s);
 return seeds.map(e=>{
  if(e.reason||e.time===null||!e.playerKey)return e;
  if(shotChunks([e],manifest).some(i=>unavailableChunks.includes(i)))return {...e,reason:'tracking_file_unavailable'};
  const position=locateShot(ordered,e.time,e.playerKey,manifest);
  if(position.reason||!position.courtM)return {...e,reason:position.reason??'invalid_position'};
  if((position.courtM[1]>10)!==e.expectedNear)return {...e,reason:'court_end_conflict'};
  // A timing/identity annotation does not verify the tracker identity after cuts.
  return {...e,...position,status:'provisional'};
 });
}

export const shotReason:Record<string,string>={contact_sequence_conflict:'Contact timing contradicts shot order',identity_unavailable:'Player identity cannot be linked',final_contact_unavailable:'Final touch is missing or belongs to another player',conflicting_annotations:'Contact annotations conflict',contact_rejected:'Contact was excluded by a reviewer',annotation_identity_conflict:'Annotation and scouting player disagree',scouting_changed:'Scouting changed since contact review',alignment_required:'Scouting-to-video alignment is needed',contact_time_unavailable:'No contact timestamp',outside_processed_window:'Outside the processed interval',tracking_gap:'Tracking gap',camera_cut_or_rejected_view:'Camera cut or rejected view',missing_or_inferred_position:'No observed player position',invalid_position:'Invalid tracking coordinate',outside_court:'Position is outside the court',end_or_identity_change:'Court end or identity changes between samples',court_end_conflict:'Scouting court end and tracking disagree',tracking_file_unavailable:'Tracking file could not be loaded'};
