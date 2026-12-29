'use client'

import { useEffect, useRef, useState } from 'react'
import type { Snapshot } from '@/lib/office/snapshot'
import type { World } from './world'
import css from './office.module.css'

const rooms = { all: 'House', desks: 'Desks', studio: 'Studio', reception: 'Reception', games: 'Games', court: 'Court', kitchen: 'Kitchen', lounge: 'Lounge' }
const time = (seconds: number) => new Date(Math.floor(seconds) * 1000).toISOString().slice(11, 19)
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export function Office() {
  const [data, setData] = useState<Snapshot | null>(null)
  const [connection, setConnection] = useState<'loading'|'waiting'|'ok'|'offline'|'denied'>('loading')
  const [selected, select] = useState(5)
  const [view, setView] = useState('house')
  const [room, setRoom] = useState('all')
  const [scene, setScene] = useState<'loading'|'ready'|'failed'>('loading')
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const world = useRef<World | null>(null)
  const [now, setNow] = useState(0)

  useEffect(() => {
    let closed = false, timer: ReturnType<typeof setTimeout>
    const abort = new AbortController()
    async function read() {
      try {
        const response = await fetch('/api/internal/office', {
          cache: 'no-store', signal: AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]),
        })
        if (closed) return
        if ([401,403,503].includes(response.status) || response.redirected) {
          setData(null)
          setConnection(response.status === 503 ? 'offline' : 'denied')
          return
        }
        if (!response.ok) throw Error()
        const value: Snapshot | null = await response.json()
        if (!closed) {
          setData(value)
          setConnection(value ? 'ok' : 'waiting')
        }
      } catch {
        if (!closed) setConnection('offline')
      } finally {
        if (!closed) {
          setNow(Date.now())
          timer = setTimeout(read, document.hidden ? 60000 : 15000)
        }
      }
    }
    void read()
    return () => { closed = true; clearTimeout(timer); abort.abort() }
  }, [])

  useEffect(() => {
    if (view !== 'house') return
    let cancelled = false
    import('./world').then(({ createOffice }) => {
      if (cancelled || !host.current) return
      world.current = createOffice(host.current, index => { if (index < 6) select(index) })
      setScene('ready')
    }).catch(() => { if (!cancelled) setScene('failed') })
    return () => { cancelled = true; world.current?.dispose(); world.current = null }
  }, [view])

  const stale = !data || connection !== 'ok' || now - data.sent > 60000 || now - data.checkpoint > 180000
  useEffect(() => {
    const tags = Array.from(labels.current?.children ?? []) as HTMLElement[]
    const busy = data?.desks.map(d => d.active && !stale) ?? []
    world.current?.update(tags, busy, selected, busy[5] ? 'tracking' : 'off')
  }, [data, selected, scene, stale])
  useEffect(() => { world.current?.focus(room) }, [scene, room])

  const status = connection === 'denied' ? 'Administrator access required' : connection === 'offline' ? 'Connection unavailable'
    : connection === 'loading' ? 'Connecting…' : !data ? 'Waiting for the local office'
    : stale ? 'Last known progress' : 'Live'
  const desk = data?.desks[selected]
  const totals = data?.totals
  function choose(index: number) {
    select(index)
    if (view !== 'house') { setScene('loading'); setView('house') }
    if (!['all','desks'].includes(room)) setRoom('desks')
  }
  return <section className={css.office}>
    <header className={css.heading}>
      <div><h1>Scouting Office</h1><p>Tapia &amp; Coello · 2026 season</p></div>
      <select className={css.switcher} aria-label="Office view" value={view} onChange={e => { setScene('loading'); setView(e.target.value) }}>
        <option value="house">3D office</option><option value="pipeline">Pipeline by specialist</option>
      </select>
      <p role="status" className={css.status} data-live={!stale}>{status}
        {data && <> · {clock(data.sent)}{!stale && <> · {data.agents} active {data.agents === 1 ? 'agent' : 'agents'}</>}</>}
      </p>
    </header>
    {data && <div className={css.desks} aria-label="Agent progress">
      {data.desks.map((d,i) => <button key={i} type="button" className="workspace-link" aria-pressed={i===selected}
        data-tone={stale || d.attention ? 'attention' : i===5 ? 'vision' : d.active ? 'active' : 'idle'}
        onClick={() => choose(i)} title={[d.name,d.stage,d.match,d.progress,d.unit].filter(Boolean).join(' · ')}>
        <strong>{d.name.split(' ')[0]}{i===5 && <small>LabVision</small>}</strong>
        <b>{d.progress}</b>
        <span>{d.attention ? d.stage : d.match || d.stage}</span>
        {d.percent !== null && <progress max={100} value={d.percent} aria-label={d.unit} />}
      </button>)}
    </div>}
    {view==='pipeline' && data ? <Pipeline pipeline={data.pipeline} initial={desk?.match} /> :
    <div className={css.layout}>
      <div className={css.house} data-camera={room}>
        <div ref={host} className={css.canvas} />
        <div ref={labels} className={css.labels}>
          {data?.desks.map((d,i) => <button key={i} className="workspace-link" aria-pressed={i===selected} onClick={() => choose(i)}
            title={d.name+' · '+d.stage} data-tone={stale || d.attention ? 'attention' : i===5 ? 'vision' : d.active ? 'active' : 'idle'}>
            {i===5 && <small>LabVision</small>}{d.name.split(' ')[0]} {d.percent !== null && <b>{d.progress}</b>}
            {d.percent !== null && <progress max={100} value={d.percent} aria-label={d.unit} />}
          </button>)}
        </div>
        {scene==='ready' ? <div className={css.tools}>
          <select aria-label="Camera view" value={room} onChange={e => setRoom(e.target.value)}>
            {Object.entries(rooms).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button type="button" className="iconbtn" aria-label="Zoom out" onClick={()=>world.current?.scale(0.84)}>−</button>
          <button type="button" className="iconbtn" aria-label="Zoom in" onClick={()=>world.current?.scale(1.2)}>+</button>
          <button type="button" className="iconbtn" aria-label="Reset camera" onClick={()=>world.current?.focus(room)}>↺</button>
        </div> : <p>{scene==='loading' ? 'Opening the house…' : '3D unavailable. Select a desk above for details.'}</p>}
      </div>
      <aside className={css.detail}>
        {desk ? <>
          <small>Station 0{selected+1} · {selected===5?'LabVision':'Scouting'}</small>
          <h2>{desk.name}</h2>
          <p>{stale ? 'Last known · ' : ''}{desk.stage}</p>
          {desk.match && <h3>{desk.match}</h3>}
          {desk.percent !== null && <>
            <div className={css.metric}><span>{desk.unit}</span><b>{desk.progress}</b></div>
            <progress max={100} value={desk.percent} aria-label={desk.unit} />
          </>}
          <dl>
            {desk.seconds !== null && desk.duration && <><dt>Recording</dt><dd>{time(desk.seconds)} / {time(desk.duration)}</dd></>}
            {desk.points !== null && <><dt>Points</dt><dd>{desk.points}</dd></>}
            {desk.shots !== null && <><dt>Shots</dt><dd>{desk.shots}</dd></>}
            {desk.model && <><dt>Model</dt><dd>{desk.model}</dd></>}
            {desk.effort && <><dt>Effort</dt><dd>{desk.effort}</dd></>}
            {desk.changed && <><dt>Last save</dt><dd>{clock(desk.changed)}</dd></>}
          </dl>
          {desk.previous && <p>Previous round · {desk.previous}</p>}
          {selected===5 && <p>Video processing can reach 100% before the results are verified.</p>}
        </> : <><h2>{status}</h2><p>{connection==='denied' ? 'Sign in with an admin account.' : 'Progress appears when the local office sends a checkpoint.'}</p></>}
        <footer>View only · Assignments and processing stay in the local office.</footer>
      </aside>
    </div>}
    {totals && <div className={css.stats}>
      <span><b>{totals.total}</b> Season matches</span>
      <span><b>{totals.charted}</b> Charted</span>
      <span><b>{totals.vision}</b> Tracked</span>
      <span><b>{totals.published}</b> Published</span>
    </div>}
  </section>
}

function elapsed(ms: number) {
  if (!ms) return '—'
  const min = Math.floor(ms / 60000)
  return min >= 60 ? Math.floor(min / 60)+'h '+min%60+'m' : min ? min+'m' : '<1m'
}

function Pipeline({pipeline, initial}: {pipeline: Snapshot['pipeline'], initial?: string}) {
  const {stages,matches} = pipeline
  const [pick,setPick] = useState(initial)
  const match = matches.find(m=>m[0]===pick) ?? matches.find(m=>m[2]==='Active') ?? matches[0]
  const max = Math.max(1,...stages.map(s=>s.elapsed))
  if (!match) return <p>Waiting for a compatible season plan.</p>
  const [name,lane,status,owner,done,partial,work,wait] = match
  return <section className={css.pipeline}>
    <h2>Pipeline by specialist</h2>
    <div><table>
      <thead><tr>{['Stage','Current owner','Active','Waiting','Blocked','Done','Active time','Wait time'].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{stages.map(s=><tr key={s.name}>
        <th>{s.name}</th><td>{s.owners.join(', ')||'—'}</td>
        <td>{s.active}</td><td>{s.waiting}</td><td>{s.blocked}</td><td>{s.done}</td>
        <td>{elapsed(s.elapsed)}<progress value={s.elapsed} max={max} aria-label={s.name+' active time'}/></td>
        <td>{elapsed(s.wait)}</td>
      </tr>)}</tbody>
    </table></div>
    <label>Match <select className={css.switcher} value={name} onChange={e=>setPick(e.target.value)}>
      {matches.map(([title],i)=><option key={i}>{title}</option>)}
    </select></label>
    <div><table>
      <thead><tr><th>Step</th><th>Status</th><th>Current owner</th><th>Active time</th><th>Wait time</th></tr></thead>
      <tbody>{stages.map((s,i)=><tr key={s.name} data-current={lane===i}>
        <th>{s.name}</th>
        <td>{lane===i?status:done[i]==='1'?(i===2&&partial?'Partial chart saved':'Done'):'Pending'}</td>
        <td>{i===lane?owner||'—':''}</td><td>{elapsed(work[i])}</td><td>{elapsed(wait[i])}</td>
      </tr>)}</tbody>
    </table></div>
    <p>Times add observed match intervals across the season, including simultaneous work. Waiting includes blocked and paused matches. Offline gaps are excluded. Follow-up tracks file cleanup after publication.</p>
  </section>
}
