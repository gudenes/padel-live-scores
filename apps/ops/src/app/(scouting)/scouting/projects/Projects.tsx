'use client'
import {useState,useEffect,useCallback,useRef} from 'react'
import Link from 'next/link'
import {useRouter,useSearchParams} from 'next/navigation'
import {LEAGUE_GROUPS} from '@/lib/scouting/match-catalog'
import {ruleFields,rounds,describeRule,parseDefinition,parseProject,type ScoutingProject,type ListedProject,type ProjectRule,type ProjectPlayer} from '@/lib/scouting/projects/rules'
import type {ProjectResults,ProjectStatus} from '@/lib/scouting/projects/data'
import CompactMatchCard from '../CompactMatchCard'
import {defaultListFilters,durationOptions,sortOptions,type ProjectListFilters} from '@/lib/scouting/projects/list-filters'
import styles from './projects.module.css'
const labels:Record<ProjectStatus,string>={not_started:'Not started',in_progress:'In progress',completed:'Completed',needs_review:'Needs review'}
function PlayerPicker({label,value,onChange}:{label:string;value?:ProjectPlayer;onChange:(p?:ProjectPlayer)=>void}){
 const [q,setQ]=useState(''),[players,setPlayers]=useState<ProjectPlayer[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(false)
 useEffect(()=>{
  if(value||q.trim().length<3)return
  const controller=new AbortController()
  const timer=setTimeout(async()=>{setLoading(true);setError('');try{
   const res=await fetch('/api/internal/scouting-player-search?q='+encodeURIComponent(q.trim()),{signal:controller.signal,cache:'no-store'}),data=await res.json()
   if(!res.ok)throw Error(data.error||'Player search failed.')
   if(!controller.signal.aborted)setPlayers(data.players)
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Search failed.')}
  finally{if(!controller.signal.aborted)setLoading(false)}},250)
  return()=>{clearTimeout(timer);controller.abort()}
 },[q,value])
 return <div className={styles.picker}>{value?<><span className={styles.note}>{label}</span><div className={styles.selected}><span>{value.name}</span><button type="button" className="ui-btn" data-variant="ghost" aria-label={'Change '+label} onClick={()=>{onChange();setQ('');setPlayers([]);setLoading(false)}}>Change</button></div></>:<><label>{label}<input className="ui-input" value={q} placeholder="Type at least 3 letters…" onChange={e=>{setQ(e.target.value);setPlayers([]);setError('');setLoading(false)}} autoComplete="off"/></label>{loading&&<p className={styles.note} role="status">Searching players…</p>}{error&&<p role="alert">{error}</p>}{players.length>0&&<ul className={styles.options} aria-label={label+' results'}>{players.map(p=><li key={p.id}><button type="button" className="ui-btn" data-variant="ghost" onClick={()=>{onChange(p);setPlayers([]);setQ('')}}>{p.name}</button></li>)}</ul>}</>}</div>
}
const blankRule=(field:ProjectRule['field']='pair'):ProjectRule=>field==='pair'||field==='player'?{field,players:[]}:{field,value:''}
export default function Projects({userId,canScout,canShare=false,readOnly=false}:{readOnly?:boolean;userId:string;canScout:boolean;canShare?:boolean}){
 const router=useRouter(),params=useSearchParams()
 const [projects,setProjects]=useState<ListedProject[]>([]),[ready,setReady]=useState(false),[local,setLocal]=useState(false)
 const [selected,setSelected]=useState(params.get('project')??''),[draft,setDraft]=useState<ScoutingProject|null>(null),[results,setResults]=useState<ProjectResults|null>(null)
 const [preview,setPreview]=useState<ProjectResults|null>(null),[page,setPage]=useState(1),[status,setStatus]=useState<ProjectStatus|''>(()=>{const key=params.get('status');return key&&Object.hasOwn(labels,key)?key as ProjectStatus:''})
 const [listFilters,setListFilters]=useState<ProjectListFilters>({...defaultListFilters})
 const [error,setError]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[confirmDelete,setConfirmDelete]=useState(false)
 const writing=useRef(false),draftVersion=useRef(0)
 const [sharePanel,setSharePanel]=useState(''),[email,setEmail]=useState(''),[notice,setNotice]=useState('')
 const project=projects.find(p=>p.id===selected)
 const request=useCallback(async(body?:unknown,signal?:AbortSignal)=>{
  const response=await fetch('/api/internal/scouting-projects',{method:body?'POST':'GET',cache:'no-store',signal,headers:{'x-project-account':userId,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined})
  const data=await response.json();if(!response.ok)throw Error(data.error||'Could not load projects.');return data
 },[userId])
 const reload=useCallback(async()=>{try{const data=await request();setProjects(data.projects);setLocal(data.local);setReady(true);setError('')}catch(e){setError(e instanceof Error?e.message:'Could not load projects.')}},[request])
 useEffect(()=>{void reload()},[reload])
 useEffect(()=>{
  if(!project||draft)return
  const controller=new AbortController();setLoading(true);setError('')
  request({action:'results',id:project.id,page,status,filters:listFilters},controller.signal).then(data=>{if(!controller.signal.aborted)setResults(data)}).catch(e=>{if(!controller.signal.aborted){setResults(null);setError(e.message)}}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[project,draft,page,status,listFilters,refresh,request])
 useEffect(()=>{
  const update=()=>{if(!writing.current&&!draft&&document.visibilityState==='visible'){void reload();setRefresh(n=>n+1)}}
  window.addEventListener('focus',update);document.addEventListener('visibilitychange',update)
  return()=>{window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update)}
 },[draft,reload])
 function edit(p?:ScoutingProject){draftVersion.current++;setDraft(p?structuredClone(p):{id:crypto.randomUUID(),name:'',revision:0,match:'all',rules:[blankRule()]});setPreview(null);setError('');setConfirmDelete(false)}
 function update(next:ScoutingProject){draftVersion.current++;setDraft(next);setPreview(null);setError('')}
 function rule(index:number,next:ProjectRule){if(draft)update({...draft,rules:draft.rules.map((r,i)=>i===index?next:r)})}
 async function changeAccess(shareId?:string){
  if(!project||project.shared||!canShare||local||writing.current)return
  writing.current=true;setBusy(true);setError('');setNotice('')
  try{
   const data=await request(shareId?{action:'revoke',id:project.id,shareId}:{action:'share',id:project.id,email})
   setProjects(data.projects);setEmail('');setNotice(shareId?'Access removed.':'Project shared. It now appears in their Projects tab.')
  }catch(e){setError(e instanceof Error?e.message:'Could not update access.')}
  finally{writing.current=false;setBusy(false)}
 }
 function home(){setSharePanel('');setNotice('');setEmail('');setSelected('');setDraft(null);setResults(null);setError('');router.replace('/scouting/projects',{scroll:false})}
 function open(p:ScoutingProject){router.replace('/scouting/projects?project='+p.id,{scroll:false});setSelected(p.id);setDraft(null);setResults(null);setPage(1);setStatus('');setListFilters({...defaultListFilters});setError('');setConfirmDelete(false)}
 async function submit(action:'save'|'preview'|'delete'){
  if(writing.current||!draft)return
  writing.current=true;setBusy(true);setError('');const version=draftVersion.current
  try{
   if(action==='preview'){
    const data=await request({action,definition:parseDefinition(draft)})
    if(version===draftVersion.current)setPreview(data)
   }else{
    const data=await request(action==='save'?{action,project:parseProject(draft)}:{action,id:draft.id,revision:draft.revision})
    setProjects(data.projects);setLocal(data.local);setReady(true);setDraft(null);setPreview(null);setResults(null);setPage(1);setStatus('');setListFilters({...defaultListFilters});setSelected(action==='save'?draft.id:'');router.replace('/scouting/projects'+(action==='save'?'?project='+draft.id:''),{scroll:false});setConfirmDelete(false)
   }
  }catch(e){setError(e instanceof Error?e.message:'Could not save project.')}
  finally{writing.current=false;setBusy(false)}
 }
 const shown=draft?preview:project?results:null
 return <main className={styles.page}>
 <h1>Matches</h1><p>Every match, with scouting insights when available.</p>
 <nav className={styles.tabs} aria-label="Match views"><Link className="ui-btn" data-variant="ghost" href="/scouting?view=all">All matches</Link><Link className="ui-btn" data-variant="ghost" href="/scouting?mine=1">My scouts</Link><Link className="ui-btn" data-variant="ghost" href="/scouting?watchlist=1">My Watchlist</Link><button className="ui-btn" data-variant="primary" aria-current="page" disabled={busy} onClick={home}>Projects</button></nav>
 {(project||draft)&&<div className={styles.breadcrumb}><button className="ui-btn" data-variant="ghost" disabled={busy} onClick={home}>← All projects</button></div>}
 {!draft&&<header className={styles.heading}><div><h2>{project?project.name:'Projects'}</h2><p>{project?.shared?'Shared with you · The owner manages the rules.':project?'Matches are included automatically when they match your rules.':'Create a scouting folder that fills itself with matching matches.'}</p></div><div className={styles.toolbar}>{project?<><button className="ui-btn" data-variant="ghost" disabled={loading||busy} onClick={()=>{void reload();setRefresh(n=>n+1)}}>Refresh matches</button>{!project.shared&&!readOnly&&<>
 {canShare&&!local&&<button className="ui-btn" data-variant="ghost" disabled={busy} aria-expanded={sharePanel===project.id} onClick={()=>{setSharePanel(sharePanel===project.id?'':project.id);setNotice('');setEmail('')}}>Share{project.shares?.length?' ('+project.shares.length+')':''}</button>}
 <button className="ui-btn" data-variant="primary" disabled={busy} onClick={()=>edit(project)}>Edit rules</button></>}</>:!readOnly&&<button className="ui-btn" data-variant="primary" disabled={!ready} onClick={()=>edit()}>+ Create project</button>}</div></header>}
 {project&&!draft&&!project.shared&&canShare&&!local&&sharePanel===project.id&&
 <form className={styles.editor} onSubmit={e=>{e.preventDefault();void changeAccess()}}>
  <fieldset disabled={busy}>
   <header><h3>Share project</h3><p>Team members see the current matches and progress. Only you can change the rules. Their scouting permissions stay the same.</p></header>
   <div className={styles.shareRow}>
    <label>Team member email<input className="ui-input" type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button className="ui-btn" data-variant="primary" type="submit">Give access</button>
   </div>
   <p className={styles.note}>The project appears in their Projects tab. No email is sent.</p>
   {project.shares?.map(member=><div className={styles.shareRow} key={member.id}>
    <span>{('role' in member?'All active scouters':member.email)}</span>
    <button type="button" className="ui-btn" data-variant="ghost" aria-label={'Remove access for '+('role' in member?'All active scouters':member.email)} onClick={()=>void changeAccess(member.id)}>Remove access</button>
   </div>)}
   {notice&&<p role="status">{notice}</p>}
  </fieldset>
 </form>}
 {ready&&selected&&!project&&!draft&&<p role="status">This project is no longer available to your account.</p>}
 {readOnly?<p className={styles.note}>Local preview · Hosted projects are read-only.</p>:local&&<p className={styles.note}>Local preview · Projects are saved on this computer. Match data comes from the connected catalog.</p>}
 {error&&<div className={styles.error} role="alert">{error} <button className="ui-btn" data-variant="ghost" disabled={busy} onClick={()=>{void reload();setRefresh(n=>n+1)}}>Reload projects</button></div>}
 {!ready&&!error&&<p role="status">Loading projects…</p>}
 {draft&&<form className={styles.editor} onSubmit={e=>{e.preventDefault();void submit('save')}}><fieldset disabled={busy}>
 <header><h2>{draft.revision?'Edit project':'Create project'}</h2><p>Choose rules once. Existing and newly added catalog matches are included whenever this project refreshes.</p></header>
 <div className={styles.fields}><label>Project name<input className="ui-input" required maxLength={80} placeholder="e.g. Tapia & Coello" value={draft.name} onChange={e=>update({...draft,name:e.target.value})}/></label><label>Include matches that satisfy<select className="ui-input" value={draft.match} onChange={e=>update({...draft,match:e.target.value as 'all'|'any'})}><option value="all">All rules (AND)</option><option value="any">Any rule (OR)</option></select></label></div>
 {draft.rules.map((r,i)=><div className={styles.rule} key={i}><label>Rule {i+1}<select className="ui-input" value={r.field} onChange={e=>rule(i,blankRule(e.target.value as ProjectRule['field']))}>{Object.entries(ruleFields).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
 {'players' in r?<div className={styles.pair}>{Array.from({length:r.field==='pair'?2:1},(_,slot)=><PlayerPicker key={r.field+slot} label={r.field==='pair'?'Player '+(slot+1):'Player'} value={r.players[slot]} onChange={p=>{const players=[...r.players];if(p)players[slot]=p;else delete players[slot];rule(i,{...r,players})}}/>)}</div>:r.field==='from'||r.field==='to'?<label>Date (Madrid)<input className="ui-input" type="date" required value={r.value} onChange={e=>rule(i,{...r,value:e.target.value})}/></label>:<label>{r.field==='round'?'Round':'Tournament tier'}<select className="ui-input" required value={r.value} onChange={e=>rule(i,{...r,value:e.target.value})}><option value="">Choose…</option>{r.field==='round'?Object.entries(rounds).map(([v,l])=><option key={v} value={v}>{l}</option>):LEAGUE_GROUPS.map(g=><optgroup key={g.label} label={g.label}>{g.options.map(([v,l])=><option value={v} key={v}>{l}</option>)}</optgroup>)}</select></label>}
 <button type="button" className="ui-btn" data-variant="ghost" aria-label={'Remove rule '+(i+1)} onClick={()=>update({...draft,rules:draft.rules.filter((_,n)=>n!==i)})}>Remove</button></div>)}
 <p className={styles.note}>Pair rules require teammates on either side. Rules apply to tournament matches across all dates unless you add date rules. Scouting status does not change project membership.</p>
 <div className={styles.toolbar}><button type="button" className="ui-btn" data-variant="ghost" disabled={draft.rules.length>=12} onClick={()=>update({...draft,rules:[...draft.rules,blankRule('tier')]})}>+ Add rule</button><button type="button" className="ui-btn" onClick={()=>void submit('preview')}>Preview matching matches</button><button className="ui-btn" data-variant="primary">{busy?'Working…':draft.revision?'Save changes':'Create project'}</button><button type="button" className="ui-btn" data-variant="ghost" onClick={()=>{setDraft(null);setPreview(null);setError('')}}>Cancel</button>{draft.revision>0&&<button type="button" className="ui-btn" data-variant="ghost" onClick={()=>setConfirmDelete(true)}>Delete project</button>}</div>
 {confirmDelete&&<div role="group" aria-label="Confirm project deletion"><p>Delete this project? Matches and scouting records will remain.</p><div className={styles.toolbar}><button type="button" className="ui-btn" onClick={()=>void submit('delete')}>Confirm delete project</button><button type="button" className="ui-btn" data-variant="ghost" onClick={()=>setConfirmDelete(false)}>Keep project</button></div></div>}
 </fieldset></form>}
 {!project&&!draft&&ready&&<>{projects.length?<div className={styles.grid}>{projects.map(p=><article className={styles.folder} key={p.id}><span className={styles.folderIcon} aria-hidden="true">▱</span><h3>{p.name}</h3>{p.shared&&<div><span className={styles.chip}>Shared with you</span></div>}<p className={styles.note}>{p.match==='all'?'All':'Any'} of {p.rules.length} rules · Dynamic matches</p><div className={styles.chips}>{p.rules.map((r,i)=><span className={styles.chip} key={i}>{describeRule(r)}</span>)}</div><footer><button className="ui-btn" data-variant="primary" onClick={()=>open(p)}>Open project →</button></footer></article>)}</div>:<section className={styles.empty}><h3>Your first scouting project</h3><p>For example: choose Tapia and Coello as a pair, then include all their matches automatically. Add a date range or tournament tier to focus your scouting.</p>{!readOnly&&<button className="ui-btn" data-variant="primary" onClick={()=>edit()}>Create a project</button>}</section>}</>}
 {project&&!draft&&<div className={styles.chips}><span className={styles.note}>{project.match==='all'?'All rules':'Any rule'}:</span>{project.rules.map((r,i)=><span key={i} className={styles.chip}>{describeRule(r)}</span>)}</div>}
 {loading&&!draft&&<p role="status">Updating matches and scouting progress…</p>}
 {shown&&<section className={styles.results} aria-busy={loading&&!draft} aria-label={draft?'Rule preview':'Project matches'}>
 <div className={styles.progress}><div className={styles.heading}><div><h3>{draft?'Preview · Scouting progress':'Scouting progress'}</h3><p><strong>{shown.counts.completed}</strong> of {shown.counts.total} matches completed{shown.counts.excludedRetirements?' · 1 retirement excluded':''}</p></div><strong>{shown.counts.total?Math.round(shown.counts.completed/shown.counts.total*100):0}%</strong></div><progress value={shown.counts.completed} max={shown.counts.total||1} aria-label="Completed scouting matches"/><div className={styles.stats}>{Object.entries(labels).map(([key,label])=><span key={key}><b>{shown.counts[key as ProjectStatus]}</b> {label.toLowerCase()}</span>)}</div><p className={styles.note}>Completion follows saved scouting scores. Byes, walkovers and cancelled matches are excluded.</p></div>
 {!draft&&<div className={styles.toolbar} role="group" aria-label="Filter by scouting status">{[['','All matches'],...Object.entries(labels)].map(([v,l])=><button key={v} className="ui-btn" data-variant={status===v?'primary':'ghost'} aria-pressed={status===v} onClick={()=>{setStatus(v as ProjectStatus|'');setPage(1)}}>{l}</button>)}</div>}
 {!draft&&<div className={styles.listFilters} aria-label="Filter project matches">
 <label>Round<select className="ui-input" value={listFilters.round} onChange={e=>{setListFilters({...listFilters,round:e.target.value});setPage(1)}}><option value="">All rounds</option>{Object.entries(rounds).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label>Duration<select className="ui-input" value={listFilters.duration} onChange={e=>{setListFilters({...listFilters,duration:e.target.value as ProjectListFilters['duration']});setPage(1)}}>{Object.entries(durationOptions).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label>Sort by<select className="ui-input" value={listFilters.sort} onChange={e=>{setListFilters({...listFilters,sort:e.target.value as ProjectListFilters['sort']});setPage(1)}}>{Object.entries(sortOptions).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label>Matches per page<select className="ui-input" value={listFilters.pageSize} onChange={e=>{setListFilters({...listFilters,pageSize:Number(e.target.value)});setPage(1)}}>{[50,100,250].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
 <button className="ui-btn" data-variant="ghost" onClick={()=>{setListFilters({...defaultListFilters});setStatus('');setPage(1)}}>Clear list filters</button>
 </div>}
 <div className={styles.pagination}><span className={styles.note}>{shown.filteredTotal} matching matches · Page {shown.page} of {shown.pages}</span>{!draft&&shown.pages>1&&<div className={styles.toolbar}><button className="ui-btn" disabled={shown.page<=1||loading} onClick={()=>setPage(shown.page-1)}>Previous</button><button className="ui-btn" disabled={shown.page>=shown.pages||loading} onClick={()=>setPage(shown.page+1)}>Next</button></div>}</div>
 {shown.matches.length?<div className={styles.matchList} aria-label="Matches list">{shown.matches.map(m=><CompactMatchCard key={m.id} row={m.card} scoutingSummary={m.summary} layout="list" user={{isScouter:canScout}} returnTo={'/scouting/projects'+(project?'?project='+project.id:'')}/>)}</div>:<section className={styles.empty}><h3>No matching matches</h3><p>{shown.counts.total?'Try another round, duration, or scouting status.':'Check your rules or keep this project: new catalog matches will appear when they qualify.'}</p></section>}
 <div className={styles.pagination}><span className={styles.note}>{shown.filteredTotal} matching matches · Page {shown.page} of {shown.pages}{draft?' · Preview shows the first page':''}</span>{!draft&&<div className={styles.toolbar}><button className="ui-btn" disabled={shown.page<=1||loading} onClick={()=>setPage(shown.page-1)}>Previous</button><button className="ui-btn" disabled={shown.page>=shown.pages||loading} onClick={()=>setPage(shown.page+1)}>Next</button></div>}</div>
 </section>}
 </main>
}
