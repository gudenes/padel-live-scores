'use client'
import {useEffect,useState} from 'react'
import {sharedReportDataBase} from './review-context'
import type {HostedVideo} from '@/app/(scouting)/scouting/[id]/report/view/HostedVideoUpload'
export type SharedVideoState={video:HostedVideo|null;loading:boolean;error:string;retry:()=>void}
export function useSharedVideo(token?:string,videoId?:string|null):SharedVideoState{
 const [attempt,setAttempt]=useState(0)
 const [state,setState]=useState<{token?:string;videoId?:string|null;video:HostedVideo|null;loading:boolean;error:string}>({video:null,loading:false,error:''})
 useEffect(()=>{
  if(!token)return
  const controller=new AbortController();let alive=true
  setState({token,videoId,video:null,loading:true,error:''})
  fetch(`${sharedReportDataBase(token)}/video${videoId?"?video="+encodeURIComponent(videoId):""}`,{cache:'no-store',signal:controller.signal}).then(async response=>{
   const data=await response.json()
   if(!response.ok)throw Error(data.error||'The uploaded video could not load.')
   if(alive)setState({token,videoId,video:data.video??null,loading:false,error:''})
  }).catch(error=>{if(alive)setState({token,videoId,video:null,loading:false,error:error instanceof Error?error.message:'The uploaded video could not load.'})})
  return()=>{alive=false;controller.abort()}
 },[token,videoId,attempt])
 return {...(state.token===token&&state.videoId===videoId?state:{video:null,loading:!!token,error:''}),retry:()=>setAttempt(value=>value+1)}
}
