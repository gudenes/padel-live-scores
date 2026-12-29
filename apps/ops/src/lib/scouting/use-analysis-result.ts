'use client'
import {analysisResultUrl,type MatchReviewContext} from './review-context';
import type {ScoutingAlignment} from './scouting-alignment';
import {useEffect,useState} from 'react'
export type AnalysisManifest={movement?:{version:1;chunks:number;timebase:'source-video-seconds'};scoutingAlignment?:ScoutingAlignment;activity?:{version:1;timebase:'source-video-seconds';windows:{start:number;end:number;segment:number}[];duration:number;method:string};version:1;start:number;end:number;duration:number;partial:boolean;broadcastOffset:number;coverage:number[][];players:{key:string;id:string|null;name:string;shortName?:string;avatar?:string;team:number}[];performance:Record<string,any>;zoneSchema:any}
export type AnalysisResult={movementReport?:{revision:number;url:string};id:string;videoId:string;updatedAt:string;manifest:AnalysisManifest;assetBase:string}
export function useAnalysisResult(context?:MatchReviewContext,videoId?:string,live=true){
 const [state,setState]=useState<{result:AnalysisResult|null;videoId:string|null;loaded:boolean;failed?:boolean}>({result:null,videoId:null,loaded:false})
 useEffect(()=>{setState({result:null,videoId:null,loaded:false});if(!context)return;let alive=true,previous="";const controller=new AbortController();
  const poll=async()=>{try{const r=await fetch(analysisResultUrl(context,videoId),{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Analysis unavailable');const d=await r.json()
   const snapshot=JSON.stringify(d)
   if(alive&&snapshot!==previous){
    previous=snapshot
    const result:AnalysisResult|null=context.provisional && d.result?.id!==context.provisional.jobId ? null : d.result
    if(result?.movementReport&&result.movementReport.revision!==context.reportRevision)delete result.movementReport
    setState({result,videoId:d.videoId,loaded:true})
   }}catch{if(alive&&!live)setState({result:null,videoId:null,loaded:true,failed:true})}};
  void poll();const timer=live?setInterval(poll,5000):undefined;return()=>{alive=false;controller.abort();clearInterval(timer)}
 },[context?.matchId,context?.manual,context?.shareToken,context?.reportRevision,context?.provisional?.jobId,videoId,live]);return state
}
