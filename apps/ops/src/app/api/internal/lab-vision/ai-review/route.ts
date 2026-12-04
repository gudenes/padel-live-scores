import {auth} from '@/lib/auth'
import {hasAdminRequestOrigin} from '@/lib/admin-request-origin'
import {jobBody} from '@/lib/lab-vision-jobs'
import {AI_REVIEW_LIMITS} from '@/lib/lab-vision/ai-review-types'
import {adjudicateAIReview,assertCurrentAnnotation,assertCurrentReviewVersion,claimAIReview,enqueueAIReviews,failReviewCapture,finishAIReview,getAIReview,listAIReviews,requireReviewId,reviewShotFilter,ReviewError,saveAIReviewEvidence} from '@/lib/lab-vision/ai-review'
import {AIReviewProviderError,evaluateAIReview,prepareReviewEvidence,reviewConfiguration,reviewEvidenceMetadata} from '@/lib/lab-vision/ai-review-provider'
export const runtime='nodejs'
export const maxDuration=90
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
async function operator(){const user=(await auth())?.user;return user?.isOperator&&user.id?user.id:null}
function failure(error:unknown){
 if(error instanceof ReviewError)return json({error:error.message},error.status)
 if((error as {code?:string})?.code==='42P01')return json({error:'AI review storage is not installed. Apply the Lab Vision AI reviews migration on this environment.'},503)
 return json({error:'AI review storage is unavailable. Refresh or contact the administrator.'},503)
}
export async function GET(req:Request){
 if(!await operator())return json({error:'Administrator access required.'},403)
 try{const params=new URL(req.url).searchParams,shot=reviewShotFilter(params.get('shot')),after=params.has('after')?requireReviewId(params.get('after'),'queue cursor'):undefined;return json({...await listAIReviews(shot,after),...reviewConfiguration(),limits:AI_REVIEW_LIMITS})}catch(e){return failure(e)}
}
export async function POST(req:Request){
 const user=await operator();if(!user||!hasAdminRequestOrigin(req))return json({error:'Administrator access and same origin required.'},403)
 let body;try{body=await jobBody(req,2500000)}catch{return json({error:'Provide a valid JSON request under 2.5 MB.'},400)}
 if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Provide a JSON action object.'},400)
 try{
  if(body.action==='enqueue')return json(await enqueueAIReviews({shot:reviewShotFilter(body.shot),annotationIds:body.annotationIds,limit:body.limit},user,reviewConfiguration().model))
  if(body.action==='adjudicate')return json({review:await adjudicateAIReview(requireReviewId(body.reviewId),user,body.decision,body.notes??'')})
  if(body.action==='capture-failed')return json({review:await failReviewCapture(requireReviewId(body.reviewId),body.error)})
  if(body.action!=='evaluate')throw new ReviewError('Unknown AI review action.')
  const id=requireReviewId(body.reviewId),existing=await getAIReview(id)
  if(existing.status==='complete')return json({review:existing})
  assertCurrentReviewVersion(existing);await assertCurrentAnnotation(existing)
  const config=reviewConfiguration();if(!config.configured)return json({error:config.configurationMessage},503)
  let evidence;try{evidence=await prepareReviewEvidence(existing,body.frames)}catch(e){return json({error:e instanceof Error?e.message:'Invalid captured frames.'},400)}
  const claimed=await claimAIReview(id,user,body.retry===true),attemptId=claimed.attemptId
  let review=claimed.review
  if(!attemptId)return json({review})
  try{review=await saveAIReviewEvidence(review,attemptId,{model:config.model,evidence:reviewEvidenceMetadata(review,evidence)})}
  catch(e){await finishAIReview(review,attemptId,{error:e instanceof ReviewError?e.message:'Evidence could not be saved; no AI request was made.'},true);throw e}
  let output
  try{output=await evaluateAIReview(review,evidence)}catch(e){
   const error=e instanceof Error?e.message:'The AI review failed.'
   const failed=await finishAIReview(review,attemptId,{error:error.slice(0,500)},true)
   return json({error:failed.error,review:failed},e instanceof AIReviewProviderError?e.status:502)
  }
  return json({review:await finishAIReview(review,attemptId,output)})
 }catch(e){return failure(e)}
}
