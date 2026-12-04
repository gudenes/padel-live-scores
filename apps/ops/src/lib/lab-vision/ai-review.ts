import {createHash,randomUUID} from 'node:crypto'
import {pgPool} from '@/lib/db'
import {shotTypes} from './annotations'
import {latestAnnotations} from './training'
import {taxonomyVersion} from './shot-taxonomy'
import {AI_REVIEW_LIMITS,AI_REVIEW_PROMPT_VERSION,reviewFrameTimes,type AIReview,type AnnotationReviewSummary,type ReviewSample} from './ai-review-types'

type Queryable={query:(sql:string,params?:any[])=>Promise<{rows:any[]}>}
type Source=Record<string,any>
const sourceSelect=`select a.id,a.supersedes,a.payload,v.file_name,v.duration_seconds,v.match_id,j.id as source_job_id,j.video_id from lab_vision_annotations a join lab_vision_jobs j on j.id=a.job_id join match_video_uploads v on v.id=j.video_id`
const sourceRecord=(r:any):Source=>({...r.payload,id:r.id,supersedes:r.supersedes,jobId:r.source_job_id,videoId:r.video_id,matchId:r.match_id,fileName:r.file_name,duration:Number(r.duration_seconds)})
const allowedSource=(s:Source)=>s.kind==='Shot contact'&&['verified','needs_review'].includes(s.status)&&s.quickDecision!=='not_contact'&&s.serveDecision!=='not_serve'
const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])])):value
export function annotationHash(source:Source){const {fileName,...material}=source;void fileName;return createHash('sha256').update(JSON.stringify(canonical(material))).digest('hex')}
async function annotationLibrary(db:Queryable=pgPool()){return latestAnnotations((await db.query(sourceSelect+' order by a.created_at,a.id')).rows.map(sourceRecord)).filter(allowedSource)}
async function currentAnnotation(id:string,db:Queryable=pgPool()){
 const row=(await db.query(sourceSelect+' where a.id=$1 and not exists(select 1 from lab_vision_annotations successor where successor.supersedes=a.id)',[id])).rows[0]
 const source=row?sourceRecord(row):null;return source&&allowedSource(source)?source:null
}
export class ReviewError extends Error{constructor(message:string,public status=400){super(message)}}
export function requireReviewId(value:unknown,label='review'){if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))throw new ReviewError(`Choose a valid ${label}.`);return value}
export function reviewShotFilter(value:unknown){if(value===undefined||value===null||value==='')return undefined;if(typeof value!=='string'||!shotTypes.includes(value as typeof shotTypes[number]))throw new ReviewError('Choose an existing annotation shot class.');return value}
const record=(row:{payload:AIReview;status:string;attempts:number;updated_at:Date|string},source:Source|null)=>({...row.payload,status:row.status,attempts:row.attempts,updatedAt:new Date(row.updated_at).toISOString(),obsolete:row.payload.promptVersion!==AI_REVIEW_PROMPT_VERSION||row.payload.taxonomyVersion!==taxonomyVersion,superseded:!source||annotationHash(source)!==row.payload.annotationSha256}) as AIReview
export function assertCurrentReviewVersion(review:AIReview){if(review.promptVersion!==AI_REVIEW_PROMPT_VERSION||review.taxonomyVersion!==taxonomyVersion)throw new ReviewError('This review uses an older rubric. Queue this annotation again with the current review rubric.',409)}
export async function assertCurrentAnnotation(review:AIReview,db:Queryable=pgPool()){
 const source=await currentAnnotation(review.annotationId,db)
 if(!source||annotationHash(source)!==review.annotationSha256)throw new ReviewError('This annotation was revised, rejected, removed, or changed. Review its latest revision from the annotation library.',409)
}

export async function listAIReviews(shot?:string,after?:string){
 const db=pgPool(),library=await annotationLibrary(db),active=new Map(library.map(s=>[s.id,s]))
 if(after&&!(await db.query("select id from lab_vision_ai_reviews where id=$1 and ($2::text is null or payload->'sample'->>'shot'=$2)",[after,shot??null])).rows.length)throw new ReviewError('The queue cursor does not belong to this shot filter.')
 const rows=(await db.query("select payload,status,attempts,updated_at from lab_vision_ai_reviews where ($1::text is null or payload->'sample'->>'shot'=$1)"+(after?' and (created_at,id)<(select created_at,id from lab_vision_ai_reviews where id=$2)':'')+' order by created_at desc,id desc limit 201',after?[shot??null,after]:[shot??null])).rows
 const reviews=rows.slice(0,200).map(r=>record(r,active.get(r.payload.annotationId)??null))
 const currentRows=(await db.query('select annotation_id,status,payload from lab_vision_ai_reviews where prompt_version=$1 and taxonomy_version=$2',[AI_REVIEW_PROMPT_VERSION,taxonomyVersion])).rows
 const byId=new Map(currentRows.map(r=>[r.annotation_id,r])),selected=library.filter(s=>!shot||s.shot===shot)
 const annotations:AnnotationReviewSummary={total:selected.length,classes:shotTypes.map(name=>({name,count:library.filter(s=>s.shot===name).length})),unreviewed:0,queued:0,running:0,failed:0,complete:0}
 for(const source of selected){const existing=byId.get(source.id);if(!existing||existing.payload.annotationSha256!==annotationHash(source))annotations.unreviewed++;else annotations[existing.status as 'queued'|'running'|'failed'|'complete']++}
 return {reviews,nextCursor:rows.length>200?reviews.at(-1)!.id:null,truncated:rows.length>200,annotations}
}
export async function getAIReview(id:string){
 const row=(await pgPool().query('select payload,status,attempts,updated_at from lab_vision_ai_reviews where id=$1',[id])).rows[0]
 if(!row)throw new ReviewError('AI review not found.',404)
 return record(row,await currentAnnotation(row.payload.annotationId))
}

function safeSample(value:Source):ReviewSample{
 for(const key of ['id','jobId','videoId','matchId'])requireReviewId(value[key],`annotation ${key}`)
 const {time,start,end,duration}=value
 if(![time,start,end,duration].every(v=>typeof v==='number'&&Number.isFinite(v))||start<0||start>time||end<time||end<=start||end>duration)throw new ReviewError('The annotation has invalid source clip bounds.')
 const box=value.box as ReviewSample['box']
 if(box&&(![box.x,box.y,box.width,box.height].every(Number.isFinite)||box.x<0||box.y<0||box.width<=0||box.height<=0||box.x+box.width>1.000001||box.y+box.height>1.000001))throw new ReviewError('The annotation has invalid box coordinates. Correct its box in the library first.')
 const player=value.player??''
 if(typeof value.shot!=='string'||!shotTypes.includes(value.shot as typeof shotTypes[number])||typeof player!=='string'||player.length>200)throw new ReviewError('The annotation has invalid labels.')
 return {id:value.id,jobId:value.jobId,videoId:value.videoId,matchId:value.matchId,candidateId:typeof value.candidateId==='string'?value.candidateId:null,fileName:typeof value.fileName==='string'?value.fileName.slice(0,300):undefined,time,start,end,duration,box:box??null,player,shot:value.shot,boxOrigin:typeof value.boxOrigin==='string'?value.boxOrigin:undefined,playerIdentityVerified:value.playerIdentityVerified===true}
}
export async function enqueueAIReviews(options:{shot?:string;annotationIds?:unknown;limit?:unknown},operator:string,model:string){
 const {shot,annotationIds}=options,limit=options.limit===undefined?5:options.limit
 if(!Number.isInteger(limit)||Number(limit)<1||Number(limit)>AI_REVIEW_LIMITS.maxBatch)throw new ReviewError(`Choose a batch of 1–${AI_REVIEW_LIMITS.maxBatch} annotations.`)
 if(annotationIds!==undefined&&(!Array.isArray(annotationIds)||!annotationIds.length||annotationIds.length>AI_REVIEW_LIMITS.maxBatch||annotationIds.some(id=>typeof id!=='string')||new Set(annotationIds).size!==annotationIds.length))throw new ReviewError(`Select 1–${AI_REVIEW_LIMITS.maxBatch} unique annotation revisions.`)
 const selectedIds=annotationIds as string[]|undefined,c=await pgPool().connect(),batchIds:string[]=[],skipped:{annotationId:string;reason:string}[]=[];let added=0
 try{
  await c.query('begin')
  // Serialize selection so concurrent requests reuse the same queued work rather than expanding batches.
  await c.query('select pg_advisory_xact_lock(hashtext($1))',['ai-review-enqueue'])
  const library=await annotationLibrary(c),current=new Map(library.map(s=>[s.id,s]))
  if(selectedIds?.some(id=>!current.has(id)||shot&&current.get(id)!.shot!==shot))throw new ReviewError('Every selected annotation must be a current, non-rejected shot in this filter.')
  const prior=(await c.query('select payload,status,attempts,updated_at from lab_vision_ai_reviews where prompt_version=$1 and taxonomy_version=$2 order by created_at,id',[AI_REVIEW_PROMPT_VERSION,taxonomyVersion])).rows
  const byId=new Map(prior.map(r=>[r.payload.annotationId,r])),counts=new Map<string,number>()
  library.forEach(s=>counts.set(s.shot,(counts.get(s.shot)??0)+1))
  const selected=library.filter(s=>(!shot||s.shot===shot)&&(!selectedIds||selectedIds.includes(s.id)))
  for(const previous of prior){
   const source=current.get(previous.payload.annotationId)
   if(batchIds.length>=Number(limit))break
   if(previous.status==='queued'&&source&&selected.some(s=>s.id===source.id)&&annotationHash(source)===previous.payload.annotationSha256)batchIds.push(previous.payload.id)
  }
  const candidates=selected.filter(s=>!byId.has(s.id)).flatMap(source=>{
   let sample:ReviewSample
   try{sample=safeSample(source)}catch(e){if(!(e instanceof ReviewError))throw e;skipped.push({annotationId:String(source.id),reason:e.message});return []}
   const reasons:string[]=[];let priority=1/(counts.get(sample.shot)??1)
   if(!sample.box){priority+=8;reasons.push('Missing hitter box')}
   if(!sample.playerIdentityVerified){priority+=4;reasons.push('Hitter identity not separately verified')}
   if(sample.boxOrigin==='pose-proposal'){priority+=2;reasons.push('Unadjusted pose-proposed box')}
   if(['Unknown','Other'].includes(sample.shot)){priority+=6;reasons.push('Unresolved shot label')}
   if((counts.get(sample.shot)??0)<20){priority+=1;reasons.push('Rare class in the annotation library')}
   return [{sample,source,priority,priorityReason:reasons.join(' · ')||'Existing annotation review'}]
  }).sort((a,b)=>b.priority-a.priority||a.sample.id.localeCompare(b.sample.id)).slice(0,Math.max(0,Number(limit)-batchIds.length))
  for(const source of selected){const previous=byId.get(source.id);if(previous&&annotationHash(source)!==previous.payload.annotationSha256)skipped.push({annotationId:source.id,reason:'This annotation changed without a new revision. Save a corrected revision in the library first.'})}
  for(const candidate of candidates){
   const now=new Date().toISOString(),review:AIReview={id:randomUUID(),annotationSha256:annotationHash(candidate.source),annotationId:candidate.sample.id,sample:candidate.sample,sourceStatus:candidate.source.status,status:'queued',createdAt:now,updatedAt:now,createdBy:operator,attempts:0,promptVersion:AI_REVIEW_PROMPT_VERSION,taxonomyVersion,model,evidenceTimes:reviewFrameTimes(candidate.sample),priorityReason:candidate.priorityReason}
   const inserted=await c.query('insert into lab_vision_ai_reviews(id,annotation_id,prompt_version,taxonomy_version,created_by,status,payload) values($1,$2,$3,$4,$5,$6,$7) on conflict(annotation_id,prompt_version,taxonomy_version) do nothing returning id',[review.id,review.annotationId,review.promptVersion,taxonomyVersion,operator,'queued',review])
   if(inserted.rows.length){added++;batchIds.push(review.id)}
  }
  await c.query('commit')
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
 const batch=[]
 for(const id of batchIds){const review=await getAIReview(id);if(review.status==='queued'&&!review.superseded&&!review.obsolete)batch.push(review)}
 return {added,skipped,batch,...await listAIReviews(shot)}
}

/** Commits the lease before provider work; no transaction remains open during network calls. */
export async function claimAIReview(id:string,operator:string,retry:boolean){
 const c=await pgPool().connect()
 try{
  await c.query('begin')
  await c.query('select pg_advisory_xact_lock(hashtext($1))',['ai-review:'+operator])
  const row=(await c.query('select payload,status,attempts,updated_at from lab_vision_ai_reviews where id=$1 for update',[id])).rows[0]
  if(!row)throw new ReviewError('AI review not found.',404)
  const review=record(row,await currentAnnotation(row.payload.annotationId,c))
  if(review.status==='complete'){await c.query('commit');return {review,attemptId:null}}
  assertCurrentReviewVersion(review);await assertCurrentAnnotation(review,c)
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
 const next={...review,...output,status:failed?'failed':'complete',updatedAt:new Date().toISOString()},c=await pgPool().connect()
 try{await c.query('begin')
  const result=await c.query("update lab_vision_ai_reviews set status=$3,payload=$4,updated_at=now() where id=$1 and attempt_id=$2 and status='running' returning id",[review.id,attemptId,next.status,next])
  if(!result.rows.length)throw new ReviewError('This review attempt is no longer current. Refresh the queue.',409)
  await c.query('update lab_vision_ai_review_attempts set finished_at=now(),payload=payload||$2::jsonb where id=$1',[attemptId,JSON.stringify({status:next.status,error:next.error??null,usage:next.usage??null})]);await c.query('commit')
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
 return getAIReview(review.id)
}
export async function saveAIReviewEvidence(review:AIReview,attemptId:string,metadata:Pick<AIReview,'model'|'evidence'>){
 const next={...review,...metadata},c=await pgPool().connect()
 try{await c.query('begin');await assertCurrentAnnotation(review,c)
  const changed=await c.query("update lab_vision_ai_reviews set payload=$3 where id=$1 and attempt_id=$2 and status='running' returning id",[review.id,attemptId,next])
  if(!changed.rows.length)throw new ReviewError('This review attempt is no longer current.',409)
  await c.query('update lab_vision_ai_review_attempts set payload=$2 where id=$1',[attemptId,{model:metadata.model,evidence:metadata.evidence,promptVersion:review.promptVersion,taxonomyVersion:review.taxonomyVersion,annotationSha256:review.annotationSha256,status:'running'}]);await c.query('commit')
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

export async function failReviewCapture(id:string,error:unknown){
 if(error!==undefined&&(typeof error!=='string'||error.length>500))throw new ReviewError('Capture errors must be text of up to 500 characters.')
 const message=typeof error==='string'&&error.trim()?error.trim():'Could not capture video evidence. Check the source video, then retry this item explicitly.'
 const changed=await pgPool().query("update lab_vision_ai_reviews set status='failed',payload=payload||$2::jsonb,updated_at=now() where id=$1 and status='queued' returning id",[id,JSON.stringify({status:'failed',error:message})])
 if(!changed.rows.length)throw new ReviewError('This review is no longer queued. Refresh before trying again.',409)
 return getAIReview(id)
}
