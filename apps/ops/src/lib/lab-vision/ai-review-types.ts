/** Browser-safe contract. AI findings never replace an annotation or a frozen test label. */
export const AI_REVIEW_PROMPT_VERSION = 'annotation-box-shot-review-v1'
export const AI_REVIEW_LIMITS = {maxBatch:20,maxFrameBytes:350000,maxDimension:1280,frameCount:5,maxAttempts:3,maxStartsPerHour:20,maxOutputTokens:1800,timeoutMs:45000,leaseMs:120000} as const
export type ReviewBox = {x:number;y:number;width:number;height:number}
export type ReviewSample = {id:string;jobId:string;videoId:string;matchId:string;candidateId?:string|null;fileName?:string;time:number;start:number;end:number;duration:number;box:ReviewBox|null;player:string;shot:string;boxOrigin?:string;playerIdentityVerified?:boolean}
export type ReviewFrame = {time:number;dataUrl:string}
type Finding<V extends string> = {verdict:V;reason:string;evidenceTimes:number[]}
export type AIReviewResult = {
 box:Finding<'correct'|'wrong_player'|'incomplete'|'oversized'|'not_visible'|'uncertain'>
 shot:Finding<'supported'|'mismatch'|'uncertain'> & {suggestedLabel:string|null}
 timing:Finding<'supported'|'suspect'|'uncertain'>
 summary:string;priority:'high'|'medium'|'low'
}
export type ReviewEvidence = {origin:'browser-captured';sourceIndependentlyVerified:false;frames:{time:number;sha256:string;width:number;height:number}[];overlaySha256:string|null;cropSha256:string|null;promptSha256:string}
export type AIReview = {
 id:string;annotationSha256:string;annotationId:string;sample:ReviewSample;sourceStatus:'verified'|'needs_review';
 status:'queued'|'running'|'complete'|'failed';createdAt:string;updatedAt:string;createdBy:string;attempts:number;
 promptVersion:string;taxonomyVersion:string;model:string;evidenceTimes:number[];priorityReason:string;
 obsolete?:boolean;
 superseded?:boolean;
 result?:AIReviewResult;evidence?:ReviewEvidence;error?:string|null;usage?:{inputTokens:number;outputTokens:number};
 decision?:'accept'|'reject'|'needs_review';decisionNotes?:string;decisionBy?:string;decisionAt?:string;
 decisionHistory?:{decision:'accept'|'reject'|'needs_review';decisionNotes:string;decisionBy:string;decisionAt:string}[];
}

export type AnnotationReviewSummary={total:number;classes:{name:string;count:number}[];unreviewed:number;queued:number;running:number;failed:number;complete:number}

export function reviewFrameTimes(sample:Pick<ReviewSample,'time'|'start'|'end'>){
 return [-.7,-.35,0,.35,.7].map(offset=>Math.max(sample.start,Math.min(sample.end,Math.round((sample.time+offset)*1000)/1000)))
}
