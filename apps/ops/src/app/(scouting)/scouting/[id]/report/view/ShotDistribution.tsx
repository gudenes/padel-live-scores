'use client';
import {useState,useEffect} from 'react';
import type {ReportView} from '@/lib/scouting/report-view';
import {shots} from '@/lib/scouting/shots';
import {endingFilters,shotDistribution,type EndingFilter} from '@/lib/scouting/shot-distribution';
import './shot-distribution.css';
import {shotColor as color} from '@/lib/scouting/shot-colors';
const label=(key:string)=>shots[key as keyof typeof shots]??'Not recorded';
export default function ShotDistribution({data,scope,focusPlayer,onSelectionChange,onPlayerSelect}:{data:ReportView;scope:string;focusPlayer?:number;onPlayerSelect?:(index:number)=>void;onSelectionChange?:(outcome:EndingFilter,shot:string|null)=>void}){
 const [outcome,setOutcome]=useState<EndingFilter>('unforced');
 const [hovered,setActive]=useState<string|null>(null);
 const [selected,setSelected]=useState<string|null>(null);
 const active=hovered??selected;
 useEffect(()=>{onSelectionChange?.(outcome,selected)},[outcome,selected,onSelectionChange]);
 const d=data.scopes[scope];const {rows,keys}=shotDistribution(d.points,outcome);
 const percent=(n:number,t:number)=>t ? Number((100*n/t).toFixed(1))+'%' : '—';
 const focused=focusPlayer == null ? null : rows[focusPlayer];
 const legend=focused ? keys.filter(k=>focused.counts[k]).sort((a,b)=>focused.counts[b]-focused.counts[a]) : keys;
 return <section className={`panel shot-breakdown${focusPlayer!=null?' sd-focused':''}`} aria-label="Shot breakdown by outcome">
  <div className="sd-heading"><div><h2>Shot breakdown by outcome</h2><p className="muted">Each chart shows the most frequent shot for this outcome. Select a slice to compare players.</p></div><span className="sd-scope">{scope==='all'?'Full match':`Set ${scope}`}</span></div>
  <div className="sd-filters" role="group" aria-label="Shot outcome">{Object.entries(endingFilters).map(([key,title])=><button className="ui-btn" key={key} aria-pressed={outcome===key} data-variant={outcome===key?'primary':'default'} onClick={()=>{setOutcome(key as EndingFilter);setActive(null);setSelected(null)}}>{title}</button>)}</div>
  <div className="sd-profiles">{data.players.map((p,i)=>{if(focusPlayer!=null&&i!==focusPlayer)return null;const row=rows[i],s=d.stats[i];
   const leading=keys.filter(k=>row.counts[k]).sort((a,b)=>row.counts[b]-row.counts[a])[0];
   const shown=active??leading;
   const count=shown ? row.counts[shown]??0 : 0;
   return <article key={p.id} className="sd-profile">
   {onPlayerSelect?<button type="button" className="ui-btn sd-player-open" data-variant="ghost" aria-label={`View ${p.name} player analysis`} onClick={()=>onPlayerSelect(i)}>
    <span className="sd-person"><img src={p.avatar} alt="" className={i<2?'sd-lime':'sd-coral'}/><span><strong>{p.shortName}</strong><small>{row.total} {outcome==='all'?'point endings':endingFilters[outcome].toLowerCase()}</small></span><b className="sd-score">{d.analysis.players[i].score?.toFixed(1)??'—'}<small>/10</small></b></span>
    <span className="sd-player-invite">View player analysis <span aria-hidden="true">↗</span></span>
   </button>:<div className="sd-person"><img src={p.avatar} alt="" className={i<2?'sd-lime':'sd-coral'}/><strong>{p.shortName}</strong></div>}
   <div className="sd-stats"><span>W <b>{s.winners}</b></span><span>UE <b>{s.unforced}</b></span><span>FE <b>{s.forced}</b></span><span>FE+ <b>{s.forcedErrorsCreated}</b></span><span>Assist <b>{s.assists}</b></span></div>
   <div className="sd-donut">
    <svg viewBox="0 0 200 200" role="group" aria-label={`${p.shortName}: ${endingFilters[outcome]}`}>
     <circle className="sd-donut-track" cx="100" cy="100" r="72" fill="none" strokeWidth="25"/>
     {keys.filter(k=>row.counts[k]).map((k,index,segments)=>{
      const share=row.counts[k]/row.total;
      const offset=segments.slice(0,index).reduce((sum,key)=>sum+row.counts[key]/row.total,0);
      const angle=(offset+share/2)*2*Math.PI-Math.PI/2;
      const shift=selected===k?9:0;
      return <circle key={k} cx="100" cy="100" r="72" fill="none" pathLength="100" stroke={color(k)} strokeWidth={active===k?31:25}
       strokeDasharray={`${share*100} ${100-share*100}`} strokeDashoffset={-offset*100} transform={`translate(${Math.cos(angle)*shift} ${Math.sin(angle)*shift}) rotate(-90 100 100)`}
       className="sd-donut-segment" data-muted={!!active&&active!==k} tabIndex={0} role="button" aria-pressed={selected===k}
       aria-label={`${label(k)}: ${row.counts[k]} of ${row.total}, ${percent(row.counts[k],row.total)}`}
       onMouseEnter={()=>setActive(k)} onMouseLeave={()=>setActive(null)} onFocus={()=>setActive(k)} onBlur={()=>setActive(null)}
       onClick={()=>{setSelected(selected===k?null:k);setActive(null)}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(selected===k?null:k);setActive(null)}}}/>
     })}
    </svg>
    <div className="sd-donut-center"><strong>{active ? percent(count,row.total) : row.total}</strong><span>{active?label(active):row.total?'point endings':'No matching endings'}</span>{active && !!row.total && <small>{count} of {row.total}</small>}</div>
   </div>
   {!focused && <div className="sd-hover" aria-live="polite">
    {shown && row.total > 0 ? <><i style={{background:color(shown)}}/>{label(shown)}
      <b>{percent(count,row.total)}</b><span>{count} / {row.total}</span>
    </> : <span>No matching endings</span>}
   </div>}
  </article>})}</div>
  {!legend.length?<p>No recorded points match this outcome in the selection.</p>:<><div className="sd-legend" aria-label="Shot colors">{legend.map(k=><button key={k} onMouseEnter={()=>setActive(k)} onMouseLeave={()=>setActive(null)} onFocus={()=>setActive(k)} onBlur={()=>setActive(null)} onClick={()=>{setSelected(selected===k?null:k);setActive(null)}} aria-pressed={selected===k}><i style={{background:color(k)}}/>{label(k)}
    {focused && <><b>{percent(focused.counts[k],focused.total)}</b><span>{focused.counts[k]} / {focused.total}</span></>}
   </button>)}</div>{focusPlayer==null&&<div className="sd-table-wrap"><table className="sd-table"><caption className="sd-caption">Counts and share of each player’s {outcome==='all'?'point endings':endingFilters[outcome].toLowerCase()}</caption><thead><tr><th>Shot type</th>{data.players.map(p=><th key={p.id}>{p.shortName}</th>)}</tr></thead><tbody>{keys.map(k=><tr key={k} data-active={active===k} onMouseEnter={()=>setActive(k)} onMouseLeave={()=>setActive(null)}><th><i style={{background:color(k)}}/>{label(k)}</th>{rows.map((r,i)=><td key={i}><b>{r.counts[k]??0}</b><span>{percent(r.counts[k]??0,r.total)}</span></td>)}</tr>)}</tbody></table></div>}</>}
  <p className="sd-note">Each percentage uses that player’s total for the selected outcome. Missing shot types remain in “Not recorded”. {outcome==='created'?'Creation uses the identified creator’s previous shot, never the defender’s missed shot.':''}</p>
 </section>;
}
