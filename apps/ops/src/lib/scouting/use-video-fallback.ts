"use client";
import {useEffect,useRef,useState,type RefObject} from 'react';

export const DIRECT_VIDEO_TIMEOUT=8000;
type Command={time:number;serial:number;play?:boolean};
type Resume={key:string;time:number;play:boolean;serial:number;muted:boolean;volume:number;rate:number};

/** One-way fallback for this source only; reopening the player tries direct again. */
export function useVideoFallback(video:RefObject<HTMLVideoElement|null>,source:{id:string;url:string;fallbackUrl?:string},command:Command){
 const key=JSON.stringify([source.id,source.url,source.fallbackUrl]);
 const [relayKey,setRelayKey]=useState<string|null>(null);
 const relay=relayKey===key;
 const url=relay?source.fallbackUrl!:source.url;
 const [readyUrl,setReadyUrl]=useState<string|null>(null);
 const latest=useRef(command);latest.current=command;
 const resume=useRef<Resume|null>(null);
 const switchRef=useRef<(()=>boolean)|null>(null);

 useEffect(()=>{
  const v=video.current;if(!v||!source.fallbackUrl)return;
  let timer:ReturnType<typeof setTimeout>|undefined,switched=false;
  let wantsPlay=latest.current.serial>0&&latest.current.play!==false;
  const clear=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined};
  const fallback=()=>{
   if(relay)return false;
   if(switched)return true;
   switched=true;clear();
   resume.current={key,time:v.readyState>=1||v.currentTime>0?v.currentTime:latest.current.time,play:wantsPlay||!v.paused,serial:latest.current.serial,muted:v.muted,volume:v.volume,rate:v.playbackRate};
   setReadyUrl(null);setRelayKey(key);return true;
  };
  switchRef.current=fallback;
  const arm=()=>{if(!relay&&!switched&&timer===undefined)timer=setTimeout(fallback,DIRECT_VIDEO_TIMEOUT)};
  const waiting=()=>{if(v.paused&&!v.seeking&&v.readyState>=3)return;setReadyUrl(null);arm()};
  const ready=()=>{if(v.readyState>=3){clear();setReadyUrl(url)}};
  const playing=()=>{wantsPlay=true;ready()};
  const play=()=>{wantsPlay=true;arm()};
  const pause=()=>{if(!v.error&&v.readyState>=2){wantsPlay=false;if(!v.seeking&&v.readyState>=3)clear()}};
  const ended=()=>{wantsPlay=false;clear()};
  const events={waiting,stalled:waiting,seeking:waiting,canplay:ready,playing,play,pause,ended,seeked:ready,timeupdate:ready};
  for(const [name,handler] of Object.entries(events))v.addEventListener(name,handler);
  if(v.readyState>=3)ready();else arm();
  return()=>{clear();switchRef.current=null;for(const [name,handler] of Object.entries(events))v.removeEventListener(name,handler)};
 },[key,url,relay,source.fallbackUrl,video]);

 function restore(v:HTMLVideoElement){
  const saved=resume.current;if(!saved||saved.key!==key||!relay)return false;
  resume.current=null;
  const changed=latest.current.serial!==saved.serial;
  v.currentTime=changed?latest.current.time:saved.time;
  v.muted=saved.muted;v.volume=saved.volume;v.playbackRate=saved.rate;
  if(changed?latest.current.play!==false:saved.play)void v.play().catch(()=>{});
  return true;
 }
 return {url,restore,tryFallback:()=>switchRef.current?.()??false,label:source.fallbackUrl?`${relay?'Relay':'Direct R2'}${readyUrl===url?'':' · connecting'}`:null,relay};
}
