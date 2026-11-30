'use client';
import {useEffect,useState} from 'react';
import type {AnalysisResult} from './use-analysis-result';
import type {ShotMapData} from '../lab-vision/shot-map';

export function useShotMap(result:AnalysisResult|null,context?:{matchId:string;manual:boolean},enabled=true){
 const key=result&&context?`${result.id}:${result.videoId}:${result.updatedAt}:${context.matchId}:${context.manual}`:'';
 const [attempt,setAttempt]=useState(0),[state,setState]=useState<{key:string;data:ShotMapData|null;error:string;loading:boolean}>({key:'',data:null,error:'',loading:false});
 useEffect(()=>{
  if(!enabled||!result||!context)return;
  const controller=new AbortController();let alive=true;
  setState({key,data:null,error:'',loading:true});
  fetch(`/api/internal/lab-vision/shot-map/${result.id}?match=${context.matchId}&kind=${context.manual?'manual':'canonical'}`,{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error??'Shot locations unavailable.');if(alive)setState({key,data,error:'',loading:false});}).catch(e=>{if(alive)setState({key,data:null,error:e instanceof Error?e.message:'Shot locations unavailable.',loading:false});});
  return()=>{alive=false;controller.abort();};
 // Reopen/refresh rereads annotations and scouting; no persistent cross-user cache.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,enabled,attempt]);
 return {...(enabled&&state.key===key?state:{key,data:null,error:'',loading:!!key&&enabled}),retry:()=>setAttempt(a=>a+1)};
}
