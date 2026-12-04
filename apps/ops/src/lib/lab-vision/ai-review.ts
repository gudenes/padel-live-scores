import {randomUUID} from 'node:crypto'
import {pgPool} from '@/lib/db'
import {taxonomyVersion} from './shot-taxonomy'
import {AI_REVIEW_LIMITS,AI_REVIEW_PROMPT_VERSION,reviewFrameTimes,type AIReview,type ReviewSample} from './ai-review-types'

export class ReviewError extends Error{constructor(message:string,public status=400){super(message)}}
export function requireReviewId(value:unknown,label='review'){if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))throw new ReviewError(`Choose a valid ${label}.`);return value}
const record=(row:{payload:AIReview;status:string;attempts:number;updated_at:Date|string})=>({...row.payload,status:row.status,attempts:row.attempts,updatedAt:new Date(row.updated_at).toISOString(),obsolete:row.payload.promptVersion!==AI_REVIEW_PROMPT_VERSION||row.payload.taxonomyVersion!==taxonomyVersion}) as AIReview
export function assertCurrentReviewVersion(review:AIReview){if(review.promptVersion!==AI_REVIEW_PROMPT_VERSION||review.taxonomyVersion!==taxonomyVersion)throw new ReviewError('This review uses an older rubric. Queue this annotation again with the current review rubric.',409)}
export async function listAIReviews(snapshotId:string,after?:string){
 const db=pgPool()
 if(after&&!(await db.query('select id from lab_vision_ai_reviews where id=$1 and snapshot_id=$2',[after,snapshotId])).rows.length)throw new ReviewError('The queue cursor does not belong to this snapshot.')
 const rows=(await db.query('select payload,status,attempts,updated_at from lab_vision_ai_reviews where snapshot_id=$1'+(after?' and (created_at,id)>(select created_at,id from lab_vision_ai_reviews where id=$2)':'')+' order by created_at,id limit 201',after?[snapshotId,after]:[snapshotId])).rows
 const reviews=rows.slice(0,200).map(record)
 return {reviews,nextCursor:rows.length>200?reviews.at(-1)!.id:null,truncated:rows.length>200}
}
export async function getAIReview(id:string){const row=(await pgPool().query('select payload,status,attempts,updated_at from lab_vision_ai_reviews where id=$1',[id])).rows[0];if(!row)throw new ReviewError('AI review not found.',404);return record(row)}

function safeSample(value:Record<string,unknown>):ReviewSample{
 for(const key of ['id','jobId','videoId','matchId'])requireReviewId(value[key],`sample ${key}`)
 const {time,start,end,duration}=value
 if(![time,start,end,duration].every(v=>typeof v==='number'&&Number.isFinite(v))||Number(start)<0||Number(start)>Number(time)||Number(end)<Number(time)||Number(end)<=Number(start)||Number(end)>Number(duration))throw new ReviewError('A selected sample has invalid source clip bounds.')
 const box=value.box as ReviewSample['box']
 if(box&&(![box.x,box.y,box.width,box.height].every(Number.isFinite)||box.x<0||box.y<0||box.width<=0||box.height<=0||box.x+box.width>1.000001||box.y+box.height>1.000001))throw new ReviewError('A selected sample has invalid box coordinates.')
 if(typeof value.shot!=='string'||value.shot.length>80||typeof value.player!=='string'||value.player.length>200)throw new ReviewError('A selected sample has invalid labels.')
 return {id:String(value.id),jobId:String(value.jobId),videoId:String(value.videoId),matchId:String(value.matchId),candidateId:typeof value.candidateId==='string'?value.candidateId:null,fileName:typeof value.fileName==='string'?value.fileName.slice(0,300):undefined,time:Number(time),start:Number(start),end:Number(end),duration:Number(duration),box:box??null,player:value.player,shot:value.shot,boxOrigin:typeof value.boxOrigin==='string'?value.boxOrigin:undefined,playerIdentityVerified:value.playerIdentityVerified===true}
}
export async function enqueueAIReviews(snapshotId:string,annotationIds:unknown,operator:string,model:string){
 const db=pgPool(),snapshot=(await db.query("select payload from lab_vision_training_artifacts where id=$1 and kind='snapshot'",[snapshotId])).rows[0]?.payload
 if(!snapshot||!Array.isArray(snapshot.samples)||typeof snapshot.sha256!=='string')throw new ReviewError('Choose an existing frozen annotation or training snapshot.',404)
 if(annotationIds!==undefined&&(!Array.isArray(annotationIds)||!annotationIds.length||annotationIds.length>AI_REVIEW_LIMITS.maxBatch||annotationIds.some(id=>typeof id!=='string')||new Set(annotationIds).size!==annotationIds.length))throw new ReviewError(`Select 1–${AI_REVIEW_LIMITS.maxBatch} unique snapshot annotations.`)
 const selectedIds=annotationIds as string[]|undefined
 if(selectedIds?.some(id=>!snapshot.samples.some((s:{id:string})=>s.id===id)))throw new ReviewError('Every selected annotation must belong to this frozen snapshot.')
 const prior=(await db.query('select annotation_id from lab_vision_ai_reviews where snapshot_id=$1 and prompt_version=$2 and taxonomy_version=$3',[snapshotId,AI_REVIEW_PROMPT_VERSION,taxonomyVersion])).rows
 const existing=new Set(prior.map(r=>r.annotation_id)),counts=new Map<string,number>()
 snapshot.samples.forEach((s:{shot:string})=>counts.set(s.shot,(counts.get(s.shot)??0)+1))
 const skipped:{annotationId:string;reason:string}[]=[]
 const candidates=snapshot.samples.filter((s:{id:string})=>selectedIds?selectedIds.includes(s.id):!existing.has(s.id)).flatMap((s:Record<string,unknown>)=>{
  let sample:ReviewSample
  try{sample=safeSample(s)}catch(e){if(!(e instanceof ReviewError))throw e;skipped.push({annotationId:String(s.id),reason:e.message});return []}
  const reasons:string[]=[];let priority=1/(counts.get(sample.shot)??1)
  if(!sample.box){priority+=8;reasons.push('Missing hitter box')}
  if(!sample.playerIdentityVerified){priority+=4;reasons.push('Hitter identity not separately verified')}
  if(sample.boxOrigin==='pose-proposal'){priority+=2;reasons.push('Unadjusted pose-proposed box')}
  if(['Unknown','Other'].includes(sample.shot)){priority+=6;reasons.push('Unresolved shot label')}
  if((counts.get(sample.shot)??0)<20){priority+=1;reasons.push('Rare class in this snapshot')}
  return [{sample,priority,priorityReason:reasons.join(' · ')||'Representative annotation review'}]
 }).sort((a:{priority:number;sample:ReviewSample},b:{priority:number;sample:ReviewSample})=>b.priority-a.priority||a.sample.id.localeCompare(b.sample.id)).slice(0,AI_REVIEW_LIMITS.maxBatch)
 const c=await db.connect();let added=0
 try{
  await c.query('begin')
  for(const candidate of candidates){
   const split=snapshot.split?.[candidate.sample.matchId];if(!['train','validation','test','review'].includes(split))throw new ReviewError('The snapshot has an unknown split assignment.')
   const now=new Date().toISOString(),review:AIReview={id:randomUUID(),snapshotId,snapshotSha256:snapshot.sha256,annotationId:candidate.sample.id,sample:candidate.sample,split,status:'queued',createdAt:now,updatedAt:now,createdBy:operator,attempts:0,promptVersion:AI_REVIEW_PROMPT_VERSION,taxonomyVersion,model,evidenceTimes:reviewFrameTimes(candidate.sample),priorityReason:candidate.priorityReason}
   const result=await c.query('insert into lab_vision_ai_reviews(id,snapshot_id,annotation_id,prompt_version,taxonomy_version,created_by,status,payload) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(snapshot_id,annotation_id,prompt_version,taxonomy_version) do nothing returning id',[review.id,snapshotId,review.annotationId,review.promptVersion,taxonomyVersion,operator,'queued',review])
   added+=result.rows.length
  }
  await c.query('commit')
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
 return {added,skipped,...await listAIReviews(snapshotId)}
}

/** Commits the lease before provider work; no transaction remains open during network calls. */
export async function claimAIReview(id:string,operator:string,retry:boolean){
 const c=await pgPool().connect()
 try{
  await c.query('begin')
  await c.query('select pg_advisory_xact_lock(hashtext($1))',['ai-review:'+operator])
  const row=(await c.query('select payload,status,attempts,updated_at from lab_vision_ai_reviews where id=$1 for update',[id])).rows[0]
  if(!row)throw new ReviewError('AI review not found.',404)
  const review=record(row)
  if(review.status==='complete'){await c.query('commit');return {review,attemptId:null}}
  assertCurrentReviewVersion(review)
  const stale=review.status==='running'&&Date.now()-Date.parse(review.updatedAt)>AI_REVIEW_LIMITS.leaseMs
  if(review.status==='running'&&!stale)throw new ReviewError('This review is already running. A second AI call was not started.',409)
  if((review.status==='failed'||stale)&&!retry)throw new ReviewError('Retry this review explicitly; failed attempts are never retried automatically.',409)
  if(review.attempts>=AI_REVIEW_LIMITS.maxAttempts)throw new ReviewError('This review reached its three-attempt limit. Review the annotation manually.',409)
  const starts=Number((await c.query("select count(*) as count from lab_vision_ai_review_attempts where started_by=$1 and started_at>now()-interval '1 hour'",[operator])).rows[0]?.count??0)
  if(starts>=AI_REVIEW_LIMITS.maxStartsPerHour)throw new ReviewError('The hourly limit of 20 AI review attempts has been reached. Continue manual review or try later.',429)
  const attemptId=randomUUID(),now=new Date().toISOString(),next:AIReview={...review,status:'running',attempts:review.attempts+1,updatedAt:now,error:null}
  await c.query("update lab_vision_ai_reviews set status='running',attempts=attempts+1,attempt_id=$2,started_at=now(),updated_at=now(),payload=$3 where id=$1",[id,attemptId,next])
  await c.query('insert into lab_vision_ai_review_attempts(id,review_id,started_by) values($1,$2,$3)',[attemptId,id,operator])
  await c.query('commit');return {review:next,attemptId}
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
}
export async function finishAIReview(review:AIReview,attemptId:string,output:Partial<AIReview>,failed=false){
 const next={...review,...output,status:failed?'failed':'complete',updatedAt:new Date().toISOString()}
 const c=await pgPool().connect()
 try{await c.query('begin')
  const result=await c.query("update lab_vision_ai_reviews set status=$3,payload=$4,updated_at=now() where id=$1 and attempt_id=$2 and status='running' returning id",[review.id,attemptId,next.status,next])
  if(!result.rows.length)throw new ReviewError('This review attempt is no longer current. Refresh the queue.',409)
  await c.query('update lab_vision_ai_review_attempts set finished_at=now(),payload=payload||$2::jsonb where id=$1',[attemptId,JSON.stringify({status:next.status,error:next.error??null,usage:next.usage??null})]);await c.query('commit')
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
 return getAIReview(review.id)
}
export async function saveAIReviewEvidence(review:AIReview,attemptId:string,metadata:Pick<AIReview,'model'|'evidence'>){
 const next={...review,...metadata},c=await pgPool().connect()
 try{await c.query('begin')
  const changed=await c.query("update lab_vision_ai_reviews set payload=$3 where id=$1 and attempt_id=$2 and status='running' returning id",[review.id,attemptId,next])
  if(!changed.rows.length)throw new ReviewError('This review attempt is no longer current.',409)
  await c.query('update lab_vision_ai_review_attempts set payload=$2 where id=$1',[attemptId,{model:metadata.model,evidence:metadata.evidence,promptVersion:review.promptVersion,taxonomyVersion:review.taxonomyVersion,snapshotSha256:review.snapshotSha256,status:'running'}]);await c.query('commit')
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
 return next
}
export async function adjudicateAIReview(id:string,operator:string,decision:unknown,notes:unknown){
 if(typeof decision!=='string'||!['accept','reject','needs_review'].includes(decision)||typeof notes!=='string'||notes.length>2000)throw new ReviewError('Choose a review decision and notes of up to 2,000 characters.')
 const patch={decision,decisionNotes:notes.trim(),decisionBy:operator,decisionAt:new Date().toISOString()}
 const result=await pgPool().query("update lab_vision_ai_reviews set payload=payload||$2::jsonb||jsonb_build_object('decisionHistory',coalesce(payload->'decisionHistory','[]'::jsonb)||jsonb_build_array($2::jsonb)),updated_at=now() where id=$1 and status='complete' returning id",[id,JSON.stringify(patch)])
 if(!result.rows.length)throw new ReviewError('Only a completed AI review can be adjudicated.',409)
 return getAIReview(id)
}
