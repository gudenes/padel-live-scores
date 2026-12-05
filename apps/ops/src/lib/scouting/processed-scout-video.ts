import {videoUuid} from './match-video'

export function processedUploadId(source:string|null){
 const id=source?.startsWith('upload:')?source.slice(7):''
 return videoUuid.test(id)?id:null
}

/** Read the HTML player's original file time on every scoring action. */
export function uploadedVideoBridge(videoId:string,video:HTMLVideoElement){
 const sessionId=crypto.randomUUID()
 const sourceUrl=new URL(video.currentSrc||video.src,location.href).href
 const page=new URL(location.pathname,location.href).href
 let seekEpoch=0
 const moved=()=>{seekEpoch++}
 video.addEventListener('seeking',moved)
 const snapshot=()=>({
  tabId:0,documentId:sessionId,videoId,mediaId:'upload:'+videoId,seekEpoch,time:video.currentTime,
  at:new Date().toISOString(),paused:video.paused,ended:video.ended,seeking:video.seeking,
  readyState:video.readyState,rate:video.playbackRate,duration:Number.isFinite(video.duration)?video.duration:null,
  seekable:Array.from({length:video.seekable.length},(_,i)=>[video.seekable.start(i),video.seekable.end(i)]),
  page,visible:true,area:1
 })
 return {provider:'upload' as const,videoId,sessionId,sourceUrl,snapshot,
  seek:(time:number)=>{video.currentTime=Math.max(0,Math.min(time,video.duration))},
  pause:async(paused:boolean)=>{if(paused)video.pause();else await video.play();return snapshot()},
  rate:(rate:number)=>{video.playbackRate=rate},
  close:()=>video.removeEventListener('seeking',moved)}
}

export function neighboringWindows(windows:{start:number}[],time:number){
 const next=windows.findIndex(w=>w.start>time+0.05)
 let previous=next<0?windows.length-1:next-1
 if(previous>=0&&Math.abs(time-windows[previous].start)<=0.05)previous--
 return {previous,next}
}
