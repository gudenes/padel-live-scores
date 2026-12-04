import {auth} from '@/lib/auth'
import {pgPool} from '@/lib/db'
import {hasAdminRequestOrigin} from '@/lib/admin-request-origin'
import {jobBody} from '@/lib/lab-vision-jobs'
import {datasetSummary,validateSplit,evaluatePredictions} from '@/lib/lab-vision/training'
import {approveLocal,online,localModel,missingSplits} from '@/lib/lab-vision/local-training'
import {resolveDatasetMetadata,applyDatasetMetadataOverride} from '@/lib/lab-vision/dataset-metadata'
import {trainingAnnotationsQuery} from '@/lib/lab-vision/dataset-metadata-query'
import {taxonomyVersion} from '@/lib/lab-vision/shot-taxonomy'
import {randomUUID,createHash} from 'node:crypto'
export const runtime='nodejs'
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
async function access(){const u=(await auth())?.user;return u?.isOperator?u.id:null}
async function annotations(){const {rows}=await pgPool().query(trainingAnnotationsQuery);const resolvedAt=new Date().toISOString();return rows.map(r=>({...r.payload,jobId:r.source_job_id,videoId:r.video_id,matchId:r.match_id,fileName:r.file_name,duration:Number(r.duration_seconds),datasetMetadata:resolveDatasetMetadata(r,resolvedAt)}))}
async function files(){const {rows}=await pgPool().query('select payload from lab_vision_training_artifacts order by created_at,id');return rows.map(r=>r.payload)}
async function save(data:any){await pgPool().query('insert into lab_vision_training_artifacts(id,kind,created_by,payload,created_at) values($1,$2,$3,$4,$5)',[data.id,data.kind,data.createdBy,data,data.createdAt]);return data}
export async function GET(){if(!await access())return json({error:'Administrator access required.'},403);
 try{const latest=datasetSummary(await annotations()).latest,artifacts=await files();return json({annotations:latest,artifacts:artifacts.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id)),checkedAt:new Date().toISOString(),runnerConnected:artifacts.some(a=>a.execution==='local'&&online(a))})}catch{return json({error:'Could not load annotations or saved training artifacts. Retry.'},500)}}
export async function POST(req:Request){if(!await access()||!hasAdminRequestOrigin(req))return json({error:'Administrator access and same origin required.'},403);
 try{const b=await jobBody(req,2000000),base={id:randomUUID(),createdAt:new Date().toISOString(),createdBy:await access(),schemaVersion:1,eligibilityPolicy:'verified-contact-box-starter-eight-v3',timebase:'source-video-seconds'}
 if(b.action==='snapshot'||b.action==='review-snapshot'){
  if(typeof b.name!=='string'||!b.name.trim()||b.name.length>80)throw Error('Give the snapshot a name (up to 80 characters).')
  const summary=datasetSummary(await annotations()),reviewOnly=b.action==='review-snapshot'
  const all=reviewOnly?summary.accepted.filter(a=>[a.time,a.start,a.end,a.duration].every(Number.isFinite)&&a.start>=0&&a.start<=a.time&&a.time<=a.end&&a.end<=a.duration&&a.end>a.start):summary.ready
  if(reviewOnly&&(!Array.isArray(b.matchIds)||!b.matchIds.length||b.matchIds.some((id:unknown)=>typeof id!=='string')))throw Error('Choose at least one match for review.')
  let samples=all.filter(a=>reviewOnly?b.matchIds.includes(a.matchId):Object.hasOwn(b.split??{},a.matchId));if(!samples.length)throw Error('No eligible clips in the selected matches.')
  const overrides=b.metadataOverrides??{}
  if(typeof overrides!=='object'||Array.isArray(overrides)||Object.keys(overrides).some(id=>!samples.some(a=>a.matchId===id)))throw Error('Metadata corrections must refer to a selected match.')
  samples=samples.map(a=>({...a,datasetMetadata:applyDatasetMetadataOverride(a.datasetMetadata,overrides[a.matchId],base.createdBy!,base.createdAt)}))
  const check=reviewOnly?{matches:[...new Set(samples.map(a=>a.matchId))],canTrain:false}:validateSplit(samples,b.split)
  const split=Object.fromEntries(check.matches.map(m=>[m,reviewOnly?'review':b.split[m]]))
  const classMapping=reviewOnly?'review-taxonomy-v1':'starter-eight-v3',purpose=reviewOnly?'annotation-review':'shot-classification-at-verified-contacts'
  return json(await save({...base,schemaVersion:2,eligibilityPolicy:reviewOnly?'accepted-shot-review-v1':base.eligibilityPolicy,kind:'snapshot',name:b.name.trim(),samples,split,canTrain:check.canTrain,sha256:createHash('sha256').update(JSON.stringify({samples,split,classMapping,taxonomyVersion})).digest('hex'),purpose,classMapping,taxonomyVersion}))
 }
 if(b.action==='approve-local'||b.action==='cancel-local'){
  const c=await pgPool().connect()
  try{await c.query('begin');const plan=(await c.query("select payload from lab_vision_training_artifacts where id=$1 and kind='plan' and created_by=$2 for update",[b.planId,base.createdBy])).rows[0]?.payload
   if(!plan||plan.execution!=='local')throw Error('Local plan unavailable.')
   const next=b.action==='approve-local'?approveLocal(plan,base.createdBy!):({...plan,status:'cancelled',finishedAt:base.createdAt})
   if(b.action==='cancel-local'&&!['preparing','awaiting_approval','queued','running'].includes(plan.status))throw Error('Run already finished.')
   await c.query('update lab_vision_training_artifacts set payload=$2 where id=$1',[plan.id,next]);await c.query('commit');return json(next)
  }catch(e){await c.query('rollback');throw e}finally{c.release()}
 }
 const all=await files(),snapshot=all.find(a=>a.id===b.snapshotId&&a.kind==='snapshot');if(!snapshot)throw Error('Choose a saved dataset snapshot.')
 if(b.action==='prepare-local'){
  if(snapshot.createdBy!==base.createdBy)throw Error('Only the snapshot owner can prepare its local run.')
  if(!snapshot.canTrain||missingSplits(snapshot).length)throw Error('Assign separate training, validation and test matches first.')
  const c=await pgPool().connect()
  try{await c.query('begin');await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['prepare-training:'+snapshot.id])
   const existing=(await c.query("select payload from lab_vision_training_artifacts where kind='plan' and created_by=$1 and payload->>'snapshotId'=$2 and payload->>'execution'='local' order by created_at desc limit 1",[base.createdBy,snapshot.id])).rows[0]?.payload
   if(existing){await c.query('commit');return json(existing)}
   const plan={...base,kind:'plan',name:'Local pose baseline',execution:'local',model:localModel,snapshotId:snapshot.id,snapshotSha256:snapshot.sha256,status:'preparing',epochs:20,maxMinutes:30,budgetEUR:0,inputs:'cached-player-pose',ballModel:'WASB unchanged'}
   await c.query('insert into lab_vision_training_artifacts(id,kind,created_by,payload,created_at) values($1,$2,$3,$4,$5)',[plan.id,plan.kind,plan.createdBy,plan,plan.createdAt]);await c.query('commit');return json(plan)
  }catch(e){await c.query('rollback');throw e}finally{c.release()}
 }
 if(b.action==='plan'){
  if(!snapshot.canTrain)throw Error('Assign separate training, validation and test matches first.')
  if(!Number.isInteger(b.epochs)||b.epochs<1||b.epochs>200||!Number.isFinite(b.budget)||b.budget<=0||b.budget>100)throw Error('Choose 1–200 epochs and a budget between €0 and €100.')
  return json(await save({...base,kind:'plan',snapshotId:snapshot.id,name:typeof b.name==='string'?b.name.slice(0,80):'Shot classifier',status:'prepared',epochs:b.epochs,budgetEUR:b.budget,inputs:'video-clips-and-pose',ballModel:'WASB unchanged',runnerConnected:false}))
 }
 if(b.action==='evaluation'){
  if(snapshot.purpose==='annotation-review')throw Error('Review collections are for annotation checks. Choose a training snapshot for classifier evaluation.')
  if(typeof b.modelVersion!=='string'||!b.modelVersion.trim()||b.modelVersion.length>80)throw Error('Provide the model version.')
  const evaluation=evaluatePredictions(snapshot,b.predictions)
  return json(await save({...base,kind:'evaluation',snapshotId:snapshot.id,modelVersion:b.modelVersion.trim(),snapshotSha256:snapshot.sha256,classMapping:snapshot.classMapping??'starter-five-v1',taxonomyVersion:snapshot.taxonomyVersion??null,...evaluation,provenance:'Imported predictions; metrics calculated against saved human labels',releaseStatus:'candidate'}))
 }
 throw Error('Unknown training action.')
 }catch(e){return json({error:e instanceof Error?e.message:'Unable to save training artifact.'},400)}}
