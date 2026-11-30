'use client';
import {useId,useMemo,useState} from 'react';
import CourtZoneMap from './CourtZoneMap';
import CourtHeatmap from './CourtHeatmap';
import {courtOccupancy,mergeCourtWindows,normalizedSprint} from '@/lib/scouting/court-analysis';
import type {SpeedSample} from '@/lib/scouting/movement-series';
import type {SprintEvent} from '@/lib/scouting/sprint-events';

type Props={view:'time'|'sprints';data:Record<string,SpeedSample[]>|null;ready:boolean;error?:string;progress:number;players:{key:string;name:string}[];rallies:{id:string;start:number|null;end:number|null}[];sprints:SprintEvent[];onSeek:(s:SprintEvent)=>void;canSeek:boolean};
const stamp=(t:number)=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
export default function CourtMovementMap({view,data,ready,error,progress,players,rallies,sprints,onSeek,canSeek}:Props){
 const [timeView,setTimeView]=useState<'zones'|'heatmap'>('zones');
 const marker=useId().replaceAll(':',''),[selected,setSelected]=useState<string|null>(null);
 const windows=useMemo(()=>mergeCourtWindows(rallies),[rallies]);
 const occupancy=useMemo(()=>courtOccupancy(data,players.map(p=>p.key),windows),[data,players,windows]);
 const paths=useMemo(()=>sprints.flatMap(s=>{const normalized=normalizedSprint(s);return normalized?[normalized]:[]}),[sprints]);
 const heatSamples=useMemo(()=>players.flatMap(p=>(data?.[p.key]??[]).filter(s=>windows.some(w=>s.time-s.duration>=w.start-.0001&&s.time<=w.end+.0001))),[data,players,windows]);
 const id=(s:SprintEvent)=>`${s.playerKey}:${s.pointId}:${s.start}`;
 function choose(s:SprintEvent){setSelected(id(s));if(canSeek)onSeek(s);}
 if(error)return <p className="em-state" role="alert">{error}</p>;
 if(!ready)return <p className="em-state" role="status">Loading saved movement… {progress}%</p>;
 if(!players.length)return <p className="em-state">No linked player tracking for this selection.</p>;
 if(view==='time'&&!occupancy.seconds)return <p className="em-state">No observed court time in the matching rallies.</p>;
 if(view==='sprints'&&!paths.length)return <p className="em-state">No mapped sprints in the matching rallies.</p>;
 return <section className="shot-location-map court-movement-map" aria-label={view==='time'?'Court time heatmap':'Sprint map'}>
  {view==='time'&&<div className="em-view-switch cm-time-view" role="group" aria-label="Court time view">{(['zones','heatmap'] as const).map(v=><button key={v} className="ui-btn" data-size="sm" data-variant={timeView===v?'primary':'default'} aria-pressed={timeView===v} onClick={()=>setTimeView(v)}>{v==='zones'?'Zones':'Heatmap'}</button>)}</div>}
  {view==='time'&&timeView==='zones'?<CourtZoneMap compact seconds={[...occupancy.zones].reverse().map(z=>z.seconds)}/>:view==='time'?<CourtHeatmap compact samples={heatSamples} loading={!ready}/>:<div className="em-court"><svg viewBox="12 16 216 216" role="group" aria-label="Normalized half-court, net at top, back glass at bottom">
   <defs><marker id={marker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#d5fa61"/></marker></defs>
   <rect x="20" y="24" width="200" height="200" className="em-court-fill"/>
   <path d="M20 164H220 M120 24V164" className="em-court-lines"/><path d="M20 24H220" className="em-net"/>
   {view==='sprints'&&paths.map(s=>{const [x,y]=s.from,[tx,ty]=s.to;return <g key={id(s)} className="cm-sprint" role="button" tabIndex={0} aria-label={`${s.playerName} sprint at ${stamp(s.start)}, ${s.peak.toFixed(1)} km/h`} aria-pressed={selected===id(s)} onClick={()=>choose(s)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(s)}}}><title>{s.playerName} · {stamp(s.start)} · {s.peak.toFixed(1)} km/h</title><path d={`M${20+x*20} ${224-y*20}L${20+tx*20} ${224-ty*20}`} stroke="transparent" strokeWidth="12"/><path d={`M${20+x*20} ${224-y*20}L${20+tx*20} ${224-ty*20}`} className="cm-sprint-line" markerEnd={`url(#${marker})`}/><circle cx={20+x*20} cy={224-y*20} r="2" fill="#fff"/></g>})}
  </svg></div>}
  {view==='time'?<>{timeView==='heatmap'&&<div className="cm-zones" aria-label="Time by court zone">{['Attack','Transition','Defence'].map((label,i)=><span key={label}><b>{occupancy.zones[2-i].percent.toFixed(0)}%</b>{label}</span>)}</div>}<p className="cm-coverage" title={`${occupancy.seconds.toFixed(1)} observed player-seconds / ${occupancy.possible.toFixed(1)} possible player-seconds. Pooled across selected players. Only complete saved observed intervals inside matching rallies count. Gaps and cuts are excluded.`}>{Math.round(occupancy.coverage)}% tracked coverage · matching rallies</p></>:<><div className="cm-sprint-summary">{paths.length} sprints · ≥12 km/h for ≥0.5s</div><div className="cm-sprint-list">{paths.map(s=><button key={id(s)} className="ui-btn" data-variant="ghost" aria-pressed={selected===id(s)} onClick={()=>choose(s)}><span>{s.playerName}</span><b>{s.peak.toFixed(1)} km/h</b><time>{stamp(s.start)}</time></button>)}</div></>}
 </section>;
}
