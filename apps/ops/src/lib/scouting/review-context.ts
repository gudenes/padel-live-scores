/** Read access follows the report visitor cookie's existing path. */
export type MatchReviewContext = {matchId:string;manual:boolean;reportRevision?:number;provisional?:{notes:import('./review-annotations').ReviewAnnotations;jobId:string;held:number[];gaps:number[]};shareToken?:string}
export function sharedReportDataBase(token:string){
 return `${token.length===22?'/s/':'/shared/report/'}${encodeURIComponent(token)}/data`
}
export function analysisResultUrl(context:MatchReviewContext,videoId?:string){
 const query=new URLSearchParams(context.shareToken?{}:{kind:context.manual?'manual':'canonical'})
 if(videoId)query.set('video',videoId)
 const base=context.shareToken?`${sharedReportDataBase(context.shareToken)}/analysis`:`/api/internal/lab-vision/results/${context.matchId}`
 return base+(query.size?'?'+query.toString():'')
}
export function shotMapUrl(context:MatchReviewContext,resultId:string){
 return context.shareToken?`${sharedReportDataBase(context.shareToken)}/shot-map/${encodeURIComponent(resultId)}`:`/api/internal/lab-vision/shot-map/${resultId}?match=${context.matchId}&kind=${context.manual?'manual':'canonical'}`
}
