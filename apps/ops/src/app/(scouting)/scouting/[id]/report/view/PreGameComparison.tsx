'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {Avatar} from '@/components/scouting/ProfileAvatar'
import {Metric} from '@/components/scouting/ProfileMetric'
import {durationScale,durationPercent,type PregameData} from '@/lib/scouting/intelligence/pregame'
import type {HistoryMatch} from '@/lib/scouting/intelligence/data'
import {playerProfileHref} from '@/lib/scouting/navigation'
import styles from './pregame.module.css'
import {createPregameStore} from './pregame-store'
const number=(v:number)=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:1}).format(v)
const rate=(wins:number,total:number)=>total?`${number(wins/total*100)}%`:'Not recorded'
const duration=(ms:number|null)=>{if(ms===null)return 'Not recorded';const m=Math.round(ms/60000);return `${Math.floor(m/60)}h ${String(m%60).padStart(2,'0')}m`}
const sections=['Comparison','Pair head-to-head','Player encounters','Scouting'] as const
export function Meetings({matches}:{matches:HistoryMatch[]}) {
 if(!matches.length)return <p>No completed meetings between these exact partnerships before this match. Check Player encounters for meetings with other partners.</p>
 const scored=matches.filter(m=>m.score.trim()).length
 return <><p className={styles.note}>{matches.length} results · {scored} with set scores{scored<matches.length?' · Winners are recorded for the remaining matches, but their set scores are missing from our historical data.':''}</p><div className={styles.meetings}>{matches.map(m=><Link key={m.id} href={`/scouting/${m.id}/report`}><span><b>{m.tournament}</b><small>{m.date?.slice(0,10)} · {m.round}</small></span><span className={styles.resultTeams}>{[0,1].map(team=><span key={team} className={m.winner===team+1?styles.winner:undefined}>{m.names.slice(team*2,team*2+2).join(' / ')}{m.winner===team+1&&<small className={styles.winnerBadge}>Winner</small>}</span>)}</span><span className={styles.score}>{m.score?<strong>{m.score}</strong>:<><strong>Result recorded</strong><small>Set scores unavailable</small></>}</span></Link>)}</div></>
}
type Store=ReturnType<typeof createPregameStore>
export default function PreGameComparison({matchId,store}:{matchId:string;store:Store}) {
 const [year,setYear]=useState('')
 return <Season key={matchId+':'+year} matchId={matchId} year={year} store={store} onYearChange={setYear}/>
}

function Season({matchId,year,store,onYearChange}:{matchId:string;year:string;store:Store;onYearChange:(year:string)=>void}){
 const [data,setData]=useState(()=>store.peek(matchId,year))
 const [error,setError]=useState('')
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
   if(data)return
   let active=true
   store.load(matchId,year).then(value=>{if(active)setData(value)},e=>{if(active)setError(e instanceof Error?e.message:'Comparison unavailable.')})
   return ()=>{active=false}
 },[matchId,year,store,data,attempt])
 if(error)return <section className="panel"><p role="alert">{error}</p><button className="ui-btn" data-variant="secondary" onClick={()=>{setError('');setAttempt(v=>v+1)}}>Retry comparison</button></section>
 if(!data)return <section className={styles.loading} role="status" aria-busy="true">
   <span>Loading pre-game comparison…</span>
   <div aria-hidden="true">{[0,1].map(team=><article key={team}>
     <div><i/><i/></div>{[0,1,2,3].map(row=><b key={row}/>)}
   </article>)}</div>
 </section>
 return <PreGameComparisonView data={data} onYearChange={onYearChange}/>
}
export function PreGameComparisonView({data,onYearChange}:{data:PregameData;onYearChange:(year:string)=>void}) {
 const [section,setSection]=useState<typeof sections[number]>('Comparison'),[player,setPlayer]=useState(0),[encounter,setEncounter]=useState(0)
 const names=data.players.map(p=>p.person.name),active=data.players[player],s=active.summary,b=active.benchmarks
 const scale=durationScale(data.players.map(p=>p.duration.ms===null?null:p.duration.ms/60000))
 const benchmarks=<section className={`panel ${styles.benchmarks}`}><div className={styles.heading}><div className={styles.playerHeading}><Avatar key={active.person.id} p={active.person}/><h2>Profile benchmarks</h2></div><label>Player<select value={player} onChange={e=>setPlayer(Number(e.target.value))}>{names.map((name,i)=><option key={i} value={i}>{name}</option>)}</select></label></div><p>History before this match · {s.matches} scouted matches · {s.points} recorded points</p>{s.matches?<div className={styles.metrics}>
  <Metric label="Average impact" value={number(s.impact/s.matches)} detail="v1.5 · per scouted match" benchmark={{metric:b.impact,actual:s.impact/s.matches,unit:'impact'}}/>
  <Metric label="Winners" value={s.points?number(s.winners/s.points*100):'—'} detail={`${s.winners} total · per 100 recorded points`} benchmark={{metric:b.winners,actual:s.points?s.winners/s.points*100:null,unit:'per 100'}}/>
  <Metric label="Unforced errors" value={s.points?number(s.unforced/s.points*100):'—'} detail={`${s.unforced} total · per 100 recorded points`} benchmark={{metric:b.unforced,actual:s.points?s.unforced/s.points*100:null,unit:'per 100'}}/>
  <Metric label="Smash conversion" value={rate(s.smashWinners,s.smashes)} detail={`${s.smashWinners} winners / ${s.smashes} attempts`} benchmark={{metric:b.smash,actual:s.smashes?s.smashWinners/s.smashes*100:null}}/>
 </div>:<p>No scouted matches recorded for this player before this match.</p>}<p className={styles.note}>{b.positionLabel} peers · {b.players} players · {b.matches} matches. Same category and period; exploratory scouting sample.</p><Link href={playerProfileHref([active.person.id])!}>Open full player profile ↗</Link></section>
 const rows:[string,(p:PregameData['players'][number])=>string][]=[['Current world rank',p=>p.person.ranking?'#'+p.person.ranking:'Not recorded'],['Match record',p=>p.season.total?`${p.season.wins}–${p.season.losses}`:'Not recorded'],['Win rate',p=>rate(p.season.wins,p.season.total)],['Titles',p=>String(p.season.titles)],['Tournaments',p=>String(p.season.tournaments)]]
 return <div className={styles.root}>
  <div className={styles.navigation} aria-label="Pre-game sections">{sections.map(t=><button key={t} className="ui-btn" data-variant={section===t?'primary':'secondary'} aria-pressed={section===t} onClick={()=>setSection(t)}>{t}</button>)}</div>
  <p className={styles.note}>Results before {new Date(data.cutoff).toLocaleString('en-GB',{timeZone:'Europe/Madrid',dateStyle:'medium',timeStyle:'short'})} Madrid. Current match excluded; rankings reflect current stored profiles.</p>
  {section==='Comparison'&&<>
   <section className="panel"><h2>The partnerships</h2><p>Together · History before this match</p><div className={styles.tableScroll}><table><thead><tr><th scope="col" data-team="lime"><div className={styles.pairPlayers}>{data.players.slice(0,2).map(p=><Link key={p.person.id} href={playerProfileHref([p.person.id])!} className={styles.pairPlayer}><Avatar p={p.person}/><span>{p.person.name}</span></Link>)}</div></th><th scope="col">Metric</th><th scope="col" data-team="coral"><div className={styles.pairPlayers}>{data.players.slice(2,4).map(p=><Link key={p.person.id} href={playerProfileHref([p.person.id])!} className={styles.pairPlayer}><Avatar p={p.person}/><span>{p.person.name}</span></Link>)}</div></th></tr></thead><tbody>{(['Match record','Win rate','Completed together'] as const).map(label=><tr key={label}><td>{label==='Match record'?`${data.pairs[0].wins}–${data.pairs[0].losses}`:label==='Win rate'?rate(data.pairs[0].wins,data.pairs[0].completed):data.pairs[0].completed}</td><th scope="row">{label}</th><td>{label==='Match record'?`${data.pairs[1].wins}–${data.pairs[1].losses}`:label==='Win rate'?rate(data.pairs[1].wins,data.pairs[1].completed):data.pairs[1].completed}</td></tr>)}</tbody></table></div><button className="ui-btn" data-variant="secondary" onClick={()=>setSection('Pair head-to-head')}>Explore exact-pair head-to-head →</button></section>
   <section className="panel"><div className={styles.heading}><div><h2>{data.year} performance</h2><p>Individual results · All partners · Official circuit records</p></div><label>Season<select value={data.year} onChange={e=>onYearChange(e.target.value)}>{data.years.map(y=><option key={y}>{y}</option>)}</select></label></div><div className={styles.tableScroll}><table><thead><tr><th scope="col">Metric</th>{data.players.map((p,i)=><th scope="col" key={p.person.id} data-team={i<2?"lime":"coral"}><Link className={styles.playerHeading} href={playerProfileHref([p.person.id])!}><Avatar p={p.person}/><span>{p.person.name}</span></Link></th>)}</tr></thead><tbody>{rows.map(([label,value])=><tr key={label}><th scope="row">{label}</th>{data.players.map((p,i)=><td key={p.person.id} data-team={i<2?"lime":"coral"}>{value(p)}{label==='Win rate'&&p.season.total>0&&<meter min={0} max={100} value={p.season.wins/p.season.total*100} aria-label={`${p.person.name} season win rate`}/>}</td>)}</tr>)}</tbody></table></div><p className={styles.note}>Rankings are current stored ranks, independent of the year filter. Scheduled matches count toward tournament participation, not the win–loss record.</p></section>
   <div className={styles.split}><section className="panel"><h2>Average match duration</h2><p>History before this match · All partners</p><div className={styles.durations}>{data.players.map((p,i)=>{const minutes=p.duration.ms===null?null:p.duration.ms/60000;return <div className={styles.durationRow} data-team={i<2?"lime":"coral"} key={p.person.id}><span>{p.person.name}</span><div className={styles.track} role="img" aria-label={`${p.person.name}: ${duration(p.duration.ms)}; shared scale 0–${scale.max} minutes`}><span style={{width:durationPercent(minutes,scale.max)+'%'}}/></div><strong>{duration(p.duration.ms)}</strong><small>{p.duration.count} matches</small></div>})}<div className={styles.durationRow} aria-hidden="true"><span/><div className={styles.axis}>{scale.ticks.map(t=><span key={t} style={{left:durationPercent(t,scale.max)+'%'}}>{t}</span>)}</div><small>minutes</small></div></div><p className={styles.note}>Completed matches with valid official duration; missing durations excluded. Every bar uses the same 0–{scale.max} minute scale.</p></section>{benchmarks}</div>
  </>}
  {section==='Pair head-to-head'&&<section className="panel"><h2>Exact-pair head-to-head</h2><p>Both partnerships together · History before this match</p><div className={styles.pairMatchup}>{[0,1].map(team=><div className={styles.pairTeam} data-team={team===0?'lime':'coral'} key={team}><div className={styles.pairPlayers}>{data.players.slice(team*2,team*2+2).map(p=><Link key={p.person.id} href={playerProfileHref([p.person.id])!} className={styles.pairPlayer}><Avatar p={p.person}/><span>{p.person.name}</span></Link>)}</div></div>)}<span className={styles.pairVersus}>vs</span></div><p>{data.meetings.length} completed meetings</p><Meetings matches={data.meetings}/></section>}
  {section==='Player encounters'&&<section className="panel"><h2>Player encounters</h2><p>Team results with all partners. These are not individual match wins.</p><div className={`${styles.navigation} ${styles.encounterChoices}`}>{data.encounters.map((e,i)=><button key={e.a+e.b} className="ui-btn" data-variant={i===encounter?'primary':'secondary'} onClick={()=>setEncounter(i)} aria-pressed={i===encounter}><span className={styles.encounterPlayer} data-team="lime"><Avatar p={data.players.find(p=>p.person.id===e.a)!.person}/><span>{data.players.find(p=>p.person.id===e.a)!.person.name}</span></span><span className={styles.encounterRecord}><span>vs</span><strong>{e.wins}–{e.losses}</strong></span><span className={styles.encounterPlayer} data-team="coral"><Avatar p={data.players.find(p=>p.person.id===e.b)!.person}/><span>{data.players.find(p=>p.person.id===e.b)!.person.name}</span></span></button>)}</div><Meetings matches={data.encounters[encounter].matches}/></section>}
  {section==='Scouting'&&benchmarks}
 </div>
}
