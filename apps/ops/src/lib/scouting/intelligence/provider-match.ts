import {readRelayedMovement} from './movement-relay-client'
import {materializedMovement} from './materialized-movement'
import 'server-only'
import {pgPool} from '@/lib/db'
import {aggregate,convertSession,type SessionRow} from './model'
import type {ProviderScope} from './provider-scope'
import {videoSource} from '../video-review'
import {scoutToVideo,validScoutingAlignment,type ScoutingAlignment} from '../scouting-alignment'
import {videoStorageReady,videoStorage} from '@/lib/match-video-storage'
import {anchorAlignment} from '@/lib/lab-vision/prepare-review'
import {viewerFile,viewerChunk} from '@/lib/lab-vision-results'
import {buildPregame} from './pregame'
import {savedReport} from '../saved-report'
import {reportView} from '../report-view'
import {grantedReportContext} from '../granted-report-context'
import {GetObjectCommand} from '@aws-sdk/client-s3'
import {getSignedUrl} from '@aws-sdk/s3-request-presigner'

export function requireMatchGrant(scope:ProviderScope,playerId:string,matchId:string){
 if(!scope.players.some(p=>p.id===playerId&&p.matches.includes(matchId)))throw Error('Match access denied')
}
export function projectMatch(row:SessionRow,playerId:string,offset:number|null,duration:number|null,alignment?:ScoutingAlignment){
 const match=convertSession(row,new Map());if(!match||!match.players.some(p=>p.id===playerId))throw Error('Unavailable scouting')
 const stats=aggregate([match],[playerId]);
 const rallies=(row.source==='video'?(row.document as {rallies?:{id:string;point?:unknown;undone?:boolean;start?:{time?:number};end?:{time?:number}}[]}).rallies:[])||[];
 const points=match.points.filter(p=>p.player===playerId).map(p=>{const r=rallies.find(r=>r.id===p.id&&r.point&&!r.undone);let start:number|null=null,end:number|null=null;
 if(offset!==null&&typeof r?.start?.time==='number'&&typeof r?.end?.time==='number'){
  const a=scoutToVideo(r.start.time,offset,alignment),b=scoutToVideo(r.end.time,offset,alignment);
  if(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b>a&&(duration===null||b<=duration)){start=a;end=b}
 }
 return {id:p.id,number:p.number,outcome:p.outcome,shot:p.shot,start,end};});
 return {revision:row.revision,updatedAt:row.updated_at,partial:match.partial,score:match.score,scouting:{points:stats.points,impact:stats.impact,winners:stats.points?stats.winners/stats.points*100:null,unforced:stats.points?stats.unforced/stats.points*100:null,smash:stats.smashes?stats.smashWinners/stats.smashes*100:null,winnerCount:stats.winners,unforcedCount:stats.unforced,smashAttempts:stats.smashes},pressure:{breakWon:stats.breakWon,breakTotal:stats.breakTotal,breakSaved:stats.breakSaved,breakFaced:stats.breakFaced},points:points.slice(0,2000),pointCount:points.length};
}
export async function providerMatch(scope:ProviderScope,playerId:string,matchId:string,resource?:string,analysisId?:string){
 requireMatchGrant(scope,playerId,matchId);
 const db=pgPool();
 const match=(await db.query(`select m.id,m.scheduled_at::text as date,t.name as tournament,m.round from matches m left join tournaments t on t.id=m.tournament_id where m.id=$1 and $2::uuid=ANY(ARRAY[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]) and m.scheduled_at >= $3::date and m.scheduled_at < $4::date`,[matchId,playerId,`${scope.year}-01-01`,`${Number(scope.year)+1}-01-01`])).rows[0];
 if(!match)throw Error('Unavailable match');
 if(resource==='pregame'){
  const context=await grantedReportContext(matchId),ids=context.players?.map(p=>p.id)||[];
  const people=(await db.query("select id,coalesce(nullif(display_name,''),name) as name,country,ranking,avatar_url,category,hand,side,height,birthplace,birthdate::text from players where id=ANY($1::uuid[])",[ids])).rows;
  const history=(await db.query(`select m.id,false as manual,m.scheduled_at::text as date,t.name as tournament,m.tournament_id as "tournamentId",t.level,m.round,m.status,m.duration,m.court,m.winner_pair as winner,
  array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id] as "playerIds",
  array[m.pair1_player1_name,m.pair1_player2_name,m.pair2_player1_name,m.pair2_player2_name] as names,
  coalesce((select string_agg(s.pair1_games::text||'–'||s.pair2_games::text,'  ' order by s.set_number) from sets s where s.match_id=m.id and s.pair1_games is not null and s.pair2_games is not null),'') as score
  from matches m left join tournaments t on t.id=m.tournament_id where m.scheduled_at < $2::timestamptz and (m.pair1_player1_id=ANY($1::uuid[]) or m.pair1_player2_id=ANY($1::uuid[]) or m.pair2_player1_id=ANY($1::uuid[]) or m.pair2_player2_id=ANY($1::uuid[])) order by m.scheduled_at desc limit 5001`,[ids,match.date])).rows;
  if(history.length>5000)throw Error('History exceeds bounded query');
  const target={...match,date:match.date,playerIds:ids,manual:false};
  const pregame=buildPregame({people,history,matches:[]},target as any,scope.year);
  return {schemaVersion:1,playerId,matchId,pregame,coverage:'Official pre-match history only. Private scouting from other matches is not included.'};
 }
 if(resource){
  if(analysisId&&!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(analysisId))throw Error('Invalid analysis');
  if(resource!=='movement-summary.json'&&!viewerFile.test(resource))throw Error('Invalid asset');
  const j=(await db.query("select j.id,j.updated_at,j.result from lab_vision_jobs j join match_video_uploads v on v.id=j.video_id where v.match_id=$1 and ($2::uuid is null or j.id=$2::uuid) and v.match_kind='canonical' and v.status='ready' and j.status='complete' and j.result->'viewer' is not null order by v.completed_at desc,(j.setup->>'analysisSeconds')::numeric desc,j.updated_at desc limit 1",[matchId,analysisId??null])).rows[0];
  const viewer=j?.result?.viewer;
  if(resource==='movement-summary.json'){
   if(!viewer)throw Error('Unavailable analysis')
   const {client,Bucket}=videoStorage()
   const asset=await materializedMovement(j,viewer,async name=>{
    if(process.env.HUB_MOVEMENT_RELAY_ORIGIN)return readRelayedMovement(scope,playerId,matchId,j.id,name)
    const object=await client.send(new GetObjectCommand({Bucket,Key:viewer.prefix+name}),{abortSignal:AbortSignal.timeout(20000)})
    if(!object.Body||!object.ContentLength||object.ContentLength>8_000_000)throw Error('Invalid tracking size')
    return JSON.parse(await object.Body.transformToString())
   })
   return {schemaVersion:1,playerId,matchId,asset}
  }

  if(!viewer||(resource.startsWith('movement-')&&!viewer.manifest.movement)||(resource!=='manifest.json'&&viewerChunk(resource)>=viewer.manifest.chunks))throw Error('Unavailable analysis asset');
  if(process.env.HUB_MOVEMENT_RELAY_ORIGIN&&resource!=='manifest.json')return {schemaVersion:1,playerId,matchId,asset:await readRelayedMovement(scope,playerId,matchId,j.id,resource)};
  const {client,Bucket}=videoStorage();const object=await client.send(new GetObjectCommand({Bucket,Key:viewer.prefix+resource}));
  if(!object.Body||!object.ContentLength||object.ContentLength>8_000_000)throw Error('Asset exceeds limit');
  const bytes=await object.Body.transformToString();if(bytes.length>8_000_000)throw Error('Asset exceeds limit');
  return {schemaVersion:1,playerId,matchId,asset:JSON.parse(bytes)};
 }
 const rows=(await db.query(`select document,players,revision,updated_at,'video' as source from operator_video_scouting_sessions where match_id=$1 union all select document,players,revision,updated_at,'admin' as source from operator_scouting_sessions where match_id=$1 and not exists(select 1 from operator_video_scouting_sessions where match_id=$1)`,[matchId])).rows;
 const row=rows[0] as SessionRow|undefined;
 if(row?.source==='video'){
  const {activeEdition}=await import('../approved-match-details')
  const edition=await activeEdition(matchId,row.revision,row.updated_at)
  if(edition)row.document=edition.document
 }
 const upload=(await db.query("select id,file_name,duration_seconds,broadcast_offset,object_key,calibration_setup from match_video_uploads where match_id=$1 and match_kind='canonical' and status='ready' order by completed_at desc limit 1",[matchId])).rows[0];
 let video:Record<string,unknown>|null=null,offset:number|null=null,duration:number|null=null,alignment:ScoutingAlignment|undefined;
 if(upload&&videoStorageReady()){
  const {client,Bucket}=videoStorage();const expiresAt=Date.now()+120000;
  const url=await getSignedUrl(client,new GetObjectCommand({Bucket,Key:upload.object_key}),{expiresIn:120});
  duration=upload.duration_seconds!=null&&Number(upload.duration_seconds)>0?Number(upload.duration_seconds):null;offset=upload.broadcast_offset!=null&&Number.isFinite(Number(upload.broadcast_offset))?Number(upload.broadcast_offset):null;
  const result=(await db.query("select result->'manifest'->'scoutingAlignment' as alignment from lab_vision_jobs where video_id=$1 and status='complete' order by updated_at desc limit 1",[upload.id])).rows[0];
  if(validScoutingAlignment(result?.alignment))alignment=result.alignment;
  video={kind:'file',url,duration,expiresAt};
 }else if(row){
  const doc=row.document as {setup?:{videoPageUrl?:string;videoSourceUrl?:string}};
  const source=videoSource(doc.setup?.videoPageUrl||doc.setup?.videoSourceUrl||'');
  if(source?.kind==='youtube'){
   const anchor=(await db.query("select recorded_seconds,replay_seconds from match_replay_alignments where match_id=$1 and match_kind='canonical' and video_url=$2",[matchId,source.url])).rows[0];
   if(anchor)offset=Number(anchor.recorded_seconds)-Number(anchor.replay_seconds);
   video={kind:'youtube',id:source.id};
  }
 }
 const analysisJob=upload?(await db.query("select id,setup,result,updated_at from lab_vision_jobs where video_id=$1 and status='complete' and result->'viewer' is not null order by (setup->>'analysisSeconds')::numeric desc,updated_at desc limit 1",[upload.id])).rows[0]:null;
 if(analysisJob){
  const candidate=analysisJob.result.viewer.manifest.scoutingAlignment;if(validScoutingAlignment(candidate))alignment=candidate;
  const setup=upload.calibration_setup??analysisJob.setup;
  if(setup?.scoutingAnchor){try{alignment=anchorAlignment(setup,{originalDocument:row?.document})??alignment}catch{offset=null;alignment=undefined}}
  const reviewed=(await db.query('select payload from lab_vision_annotation_alignments where job_id=$1',[analysisJob.id])).rows[0]?.payload;
  if(!alignment?.segments?.length&&reviewed&&reviewed.method!=='user-first-scouted-point'&&Number.isFinite(reviewed.offset))alignment={version:1,offsetSeconds:reviewed.offset,method:'reviewed-shot-alignment'};
 }
 const context=await grantedReportContext(matchId);
 const report=row?reportView(savedReport(row,row.source),context):null;
 if(report){
  report.players=report.players.map(p=>({...p,country:context.players?.find(q=>q.id===p.id)?.country??null}));
  report.videoUrl=video?.kind==='file'?String(video.url):video?.kind==='youtube'?`https://www.youtube.com/watch?v=${video.id}`:null;
  report.replayAlignment={recorded_seconds:0,replay_seconds:0};
  for(const section of Object.values(report.scopes))for(const rally of section.taps){
   const a=rally.start==null||offset==null?NaN:scoutToVideo(rally.start,offset,alignment),b=rally.end==null||offset==null?NaN:scoutToVideo(rally.end,offset,alignment);
   const valid=Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b>a&&(duration==null||b<=duration);rally.start=valid?a:null;rally.end=valid?b:null;
  }
 }

 const analysis=analysisJob?{id:analysisJob.id,videoId:upload.id,updatedAt:analysisJob.updated_at,materializedMovement:true,manifest:{...analysisJob.result.viewer.manifest,broadcastOffset:0,scoutingAlignment:{version:1,offsetSeconds:0,method:'provider-normalized-video-clock'}}}:null;
 const review=row?projectMatch({...row,...match,match_id:matchId,manual:false},playerId,offset,duration,alignment):null;
 return {schemaVersion:1,matchId,playerId,report,context,analysis,capabilities:{fullMatch:true,notes:false,upload:false,analysisWrite:false},review,video,videoStatus:video?'available':upload?'storage-unavailable':'not-available',scope:'Full report for explicitly granted match',updatedAt:new Date().toISOString()};
}
