import {GetObjectCommand} from '@aws-sdk/client-s3'
import {videoStorage} from './match-video-storage'

const headers={'Cache-Control':'private, no-store','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
export const playbackError=(status:number,message:string)=>Response.json({error:message},{status,headers})
const CHUNK=8*1024*1024
function range(header:string,size:number){
 const match=/^bytes=(\d*)-(\d*)$/.exec(header)
 if(!match||(!match[1]&&!match[2]))return null
 let start:number,end:number
 if(!match[1]){
  const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return null
  start=Math.max(0,size-suffix);end=size-1
 }else{start=Number(match[1]);end=match[2]?Number(match[2]):size-1}
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||start>end)return null
 return {start,end:Math.min(end,size-1,start+CHUNK-1)}
}

/** Caller must authorize the ready upload before passing its stored object key. */
export async function streamMatchVideo(req:Request,row:{object_key:string;byte_size:number|string;file_name:string},head=false){
 const size=Number(row.byte_size)
 if(!Number.isSafeInteger(size)||size<=0)return playbackError(503,'Video is unavailable.')
 const base={...headers,'Content-Type':/\.webm$/i.test(row.file_name)?'video/webm':'video/mp4'}
 if(head)return new Response(null,{headers:{...base,'Content-Length':String(size)}})
 // If-Range without a matching validator must return the full representation.
 const requested=req.headers.has('if-range')?null:req.headers.get('range')
 const part=requested?range(requested,size):null
 if(requested&&!part)return new Response(null,{status:416,headers:{...base,'Content-Range':`bytes */${size}`}})
 const {client,Bucket}=videoStorage()
 const result=await client.send(new GetObjectCommand({Bucket,Key:row.object_key,...(part?{Range:`bytes=${part.start}-${part.end}`}:{})}),{abortSignal:req.signal})
 const length=part?part.end-part.start+1:size
 if(!result.Body||result.ContentLength!==length){await result.Body?.transformToWebStream().cancel();throw Error('Incomplete video response')}
 return new Response(result.Body.transformToWebStream(),{status:part?206:200,headers:{...base,'Content-Length':String(length),...(part?{'Content-Range':`bytes ${part.start}-${part.end}/${size}`}:{})}})
}
