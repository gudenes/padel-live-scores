'use client';
import {useEffect,useState} from 'react';
import {type ShotMapData,type ShotEvent} from '@/lib/lab-vision/shot-map';
import './shot-location-map.css';

const labels={unforced:'UE',forced:'FE',winner:'Winner',rally:'Rally shot'};
const tones={unforced:'ue',forced:'fe',winner:'winner',rally:'rally'};
const stamp=(t:number)=>`${String(Math.floor(t/60)).padStart(2,'0')}:${(t%60).toFixed(2).padStart(5,'0')}`;
const touchLabel=(e:ShotEvent)=>e.touchIndex===null?'Missing final contact':`Touch ${e.touchIndex+1}`;
type Props={events:ShotEvent[];clock?:number;data:ShotMapData|null;loading?:boolean;error?:string;selectedRallyId?:string;canSeek?:boolean;onSeek:(event:ShotEvent)=>void;onRetry?:()=>void};
export default function ShotLocationMap({events,clock=0,data,loading,error,selectedRallyId,canSeek=true,onSeek,onRetry}:Props){
 const [selected,setSelected]=useState<string|null>(null);
 useEffect(()=>{setSelected(prev=>data?.events.find(e=>e.candidateId===prev)?.rallyId===selectedRallyId?prev:null)},[selectedRallyId,data]);
 useEffect(()=>{setSelected(null)},[data?.jobId]);
 const plotted=events.filter(e=>e.status==='provisional'&&e.normalizedM);
 function choose(e:ShotEvent){setSelected(e.candidateId);if(canSeek&&e.time!==null)onSeek(e);}
 const timed=[...plotted].filter(e=>e.time!==null).sort((a,b)=>a.time!-b.time!);
 const previous=timed.findLast(e=>e.time!<clock-.05),next=timed.find(e=>e.time!>clock+.05);
 return <section className="shot-location-map" aria-label="Shot location map">
  {loading?<p className="em-state" role="status">Loading shots…</p>:error?<div className="em-state" role="alert"><p>{error}</p>{onRetry&&<button className="ui-btn" onClick={onRetry}>Retry</button>}</div>:!data?<p className="em-state">Open a video with published Lab Vision tracking and saved scouting to see shot locations.</p>:<>
  <div className="em-shot-navigation" role="group" aria-label="Matching shot navigation"><button className="ui-btn" data-size="sm" aria-label="Previous matching shot" disabled={!canSeek||!previous} onClick={()=>previous&&choose(previous)}>←</button><span aria-live="polite">{plotted.length} shots</span><button className="ui-btn" data-size="sm" aria-label="Next matching shot" disabled={!canSeek||!next} onClick={()=>next&&choose(next)}>→</button></div>
  {!events.length?<p className="em-state">No recorded shots match these filters.</p>:<>
  <div className="em-court"><svg viewBox="12 16 216 216" role="group" aria-label="Normalized half-court, net at top, back glass at bottom">
   <rect x="20" y="24" width="200" height="200" rx="2" className="em-court-fill"/><path d="M20 164H220 M120 24V164" className="em-court-lines"/><path d="M20 24H220" className="em-net"/>
   {[...plotted].sort((a,b)=>Number(a.outcome!=='rally')-Number(b.outcome!=='rally')).map(e=>{const[x,y]=e.normalizedM!,cx=20+x*20,cy=224-y*20,active=selected===e.candidateId;return <g key={e.candidateId} className={`em-marker em-${tones[e.outcome]}${e.timing==='estimated'?' em-estimated':''}${active?' em-selected':''}`} role="button" tabIndex={0} aria-label={`${labels[e.outcome]} · Point ${e.point} · ${touchLabel(e)} · ${e.playerName} · ${e.time===null?'Untimed':stamp(e.time)}`} aria-pressed={active} onClick={()=>choose(e)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(e)}}}><title>{e.playerName} · {labels[e.outcome]} · Point {e.point} · {touchLabel(e)}</title>{e.outcome==='forced'?<rect x={cx-4} y={cy-4} width="8" height="8" rx="1"/>:e.outcome==='winner'?<path d={`M${cx} ${cy-5}l5 5-5 5-5-5Z`}/>:<circle cx={cx} cy={cy} r={e.outcome==='rally'?2.4:4}/>}</g>})}
   <path d="M20 164H220 M120 24V164" className="em-court-lines em-court-overlay"/>
  </svg></div>
  <div className="em-legend" title={`${plotted.length} provisional locations · ${events.length-plotted.length} excluded. Player positions at contact; not ball landing locations.`}>{(['rally','winner','unforced','forced'] as const).map(o=><span key={o} className={`em-${tones[o]}-text`}>{o==='winner'?'◆':o==='forced'?'■':'●'} {labels[o]} <b>{plotted.filter(e=>e.outcome===o).length}</b></span>)}<small>Dashed = estimated timing</small></div>
  </>}

  </>}
 </section>;
}
