import {processedUploadId} from './processed-scout-video'
import {videoUuid} from './match-video'
import {youtubeId} from './live-video-clock'
import {redbullSource} from './redbull-video-bridge'
const canonical=(value:unknown)=>typeof value==='string'&&youtubeId(value)?'https://www.youtube.com/watch?v='+youtubeId(value):typeof value==='string'?redbullSource(value):null
export function sessionVideoSource(session:{document?:{setup?:{processedVideoId?:string;videoSourceUrl?:unknown;videoPageUrl?:unknown};selectedMatch?:{videoUrl?:unknown}}}|null|undefined){
 const doc=session?.document
 if(doc?.setup?.processedVideoId&&videoUuid.test(doc.setup.processedVideoId))return 'upload:'+doc.setup.processedVideoId
 return canonical(doc?.setup?.videoSourceUrl)||canonical(doc?.setup?.videoPageUrl)||canonical(doc?.selectedMatch?.videoUrl)
}
/** Reads links only. A production fallback never imports or writes production scouting state. */
export async function restoreLiveVideo({matchId,manual=false,localTest,cached,request=fetch,signal}:{matchId:string;manual?:boolean;localTest:boolean;cached:string;request?:typeof fetch;signal?:AbortSignal}){
 const stored=processedUploadId(cached)?cached:canonical(cached);if(stored)return stored
 const production=`/api/internal/${manual?'manual-video-scouting':'video-scouting'}/${matchId}`
 const endpoints=localTest?[`/api/internal/scouting/${matchId}/live-session${manual?"?kind=manual":""}`,production]:[production]
 for(const endpoint of endpoints){
  const response=await request(endpoint,{cache:'no-store',signal})
  if(!response.ok)throw Error('Could not restore the saved video. Please retry; your saved scouting has not changed.')
  const data=await response.json();const source=sessionVideoSource(data.session)
  if(source)return source
 }
 return null
}
