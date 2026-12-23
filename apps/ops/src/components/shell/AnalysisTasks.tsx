'use client'
import {pollAdmin} from './admin-poll'
import {useEffect,useRef,useState} from 'react'
import {analysisProgress} from '@/lib/scouting/analysis-progress'
import styles from './analysis-tasks.module.css'
type Task={id:string;status:string;stage:string;progress?:{processed:number;total:number};updated_at:string;name:string;href:string}
export default function AnalysisTasks(){
 const [tasks,setTasks]=useState<Task[]>([]),[open,setOpen]=useState(false),[error,setError]=useState(false),[allowed,setAllowed]=useState(false),[seen,setSeen]=useState<string[]>([]),[notice,setNotice]=useState('')
 const container=useRef<HTMLDivElement>(null),previous=useRef<Map<string,string>|null>(null),storageKey=useRef('')
 const key=(t:Task)=>`${t.id}:${t.status}`
 useEffect(() => pollAdmin<{userId:string; tasks:Task[]}>(
   '/api/internal/lab-vision/tasks', 10_000,
   ({userId,tasks:rows}) => {
     setAllowed(true)
     setError(false)
     const nextKey = `lab-vision-task-seen:${userId}`
     if (nextKey !== storageKey.current) {
       storageKey.current = nextKey
       previous.current = null
       setNotice('')
     }
     try {
       const saved = JSON.parse(localStorage.getItem(nextKey) || '[]')
       setSeen(Array.isArray(saved) ? saved : [])
     } catch { setSeen([]) }
     if (previous.current) {
       const changed = rows.find(t => previous.current?.has(t.id) &&
         previous.current.get(t.id) !== t.status && ['complete','failed'].includes(t.status))
       if (changed) setNotice(changed.status === 'complete'
         ? `Analysis ready: ${changed.name}` : `Analysis needs attention: ${changed.name}`)
     }
     previous.current = new Map(rows.map(t => [t.id,t.status]))
     setTasks(rows)
   },
   () => { setAllowed(false); setTasks([]); setNotice(''); setOpen(false) },
   () => setError(true), 'lab-vision:jobs-changed',
 ), [])
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!container.current?.contains(e.target as Node))setOpen(false)};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close)},[])
 const active=tasks.filter(t=>['queued','running'].includes(t.status)).length,newCount=tasks.filter(t=>['complete','failed'].includes(t.status)&&!seen.includes(key(t))).length
 function markSeen(){const values=tasks.filter(t=>!['queued','running'].includes(t.status)).map(key);setSeen(values);try{localStorage.setItem(storageKey.current,JSON.stringify(values))}catch{}}
 if(!allowed)return null
 return <div className={styles.root} ref={container} onKeyDown={e=>{if(e.key==='Escape')setOpen(false)}}>
 <button className={`iconbtn ${styles.trigger}`} aria-label={`Analysis tasks${active?`: ${active} in progress`:''}${newCount?`, ${newCount} new updates`:''}`} aria-expanded={open} aria-controls="analysis-task-list" title="Analysis tasks" onClick={()=>{setOpen(!open);setNotice('')}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>{active+newCount>0&&<b className={styles.badge}>{active+newCount>9?'9+':active+newCount}</b>}</button>
 {notice&&<div className={styles.toast} role="status">{notice}<button className="ui-btn" onClick={()=>{setOpen(true);setNotice('')}}>View tasks</button><button className="ui-btn" aria-label="Dismiss analysis notification" onClick={()=>setNotice('')}>×</button></div>}
 {open&&<section className={styles.panel} id="analysis-task-list" aria-label="Your analysis tasks"><header><div><strong>Analysis tasks</strong><p>{active?`${active} in progress`:'No analyses running'} · Your jobs only</p></div><button className="ui-btn" aria-label="Close analysis tasks" onClick={()=>setOpen(false)}>×</button></header>{error&&<p role="alert">Updates unavailable. Retrying automatically.</p>}{!tasks.length?<p>Your analyses will appear here when you start processing a match.</p>:<ul>{tasks.map(t=>{const view=analysisProgress(t),running=['queued','running'].includes(t.status);return <li key={t.id}><a href={t.href} onClick={()=>setOpen(false)}><span className={styles.state} data-active={running} data-failed={t.status==='failed'}>{running?'◌':t.status==='complete'?'✓':t.status==='failed'?'!':'–'}</span><div><strong>{t.status==='complete'?'Analysis ready':t.status==='failed'?'Needs attention':view.title}</strong><p>{t.name.replace(/\.mp4$/i,'')}</p><small>{view.percent!==null&&running?`${view.percent}% of current step · `:''}{t.status==='complete'?'Review results':t.status==='failed'?'Open match for details':'Open progress'}{!running&&!seen.includes(key(t))?' · New':''}</small></div><span aria-hidden="true">›</span></a></li>})}</ul>}<footer><span>Recent jobs · last 7 days</span>{newCount>0&&<button className="ui-btn" onClick={markSeen}>Mark updates seen</button>}</footer></section>}
 </div>
}
