'use client'

import { useState, useMemo, type ReactNode } from 'react'
import { shots, type Shot } from '@/lib/scouting/shots'
import ContextHint from '@/components/ContextHint'
import Surface from './MovementSurface'
import { profileZones } from './profile-zones.mjs'
import { zoneColors } from './RoleCourts'
import type { Pattern } from '@/lib/scouting/intelligence/profile-analysis'
import base from './analysis.module.css'
import css from './patterns.module.css'

type Side = 'all' | 'forehand' | 'backhand'
function group(rows: Pattern[]) {
  const summarize = (sample: Pattern[]) => {
    const points = new Map(sample.map((p) => [p.match + '/' + p.point, p.won]))
    const heat: Record<string, number> = {}
    for (const p of sample)
      if (p.cell >= 0) {
        const key = (p.cell % 10) + ',' + (10 + Math.floor(p.cell / 10))
        heat[key] = (heat[key] ?? 0) + 1
      }
    return {
      count: sample.length,
      points: points.size,
      wins: [...points.values()].filter(Boolean).length,
      heat,
    }
  }
  const byShot = [...new Set(rows.map((r) => r.type))]
    .map((type) => ({ type, ...summarize(rows.filter((p) => p.type === type)) }))
    .sort((a, b) => b.count - a.count)
  return { ...summarize(rows), byShot, matches: new Set(rows.map((p) => p.match)).size }
}
const empty: never[] = []
const format = (n: number) => n.toLocaleString('en')
const percent = (n: number, d: number) => (d ? ((n / d) * 100).toFixed(1) + '%' : '—')
const name = (type: string) => shots[type as Shot] ?? type

export default function ShotPatterns({ archive, rows }: { archive: ReactNode; rows: Pattern[] }) {
  const groups = useMemo(
    () => ({
      all: group(rows),
      forehand: group(rows.filter((r) => r.side === 'forehand')),
      backhand: group(rows.filter((r) => r.side === 'backhand')),
    }),
    [rows],
  )
  const [side, setSide] = useState<Side>('all')
  const [shot, setShot] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [pin, setPin] = useState<number | null>(null)
  const sample = groups[side]
  const current = sample.byShot.find((t) => t.type === shot) ?? sample
  const cells = Object.entries(current.heat)
  const mapped = cells.reduce((n, [, v]) => n + v, 0)
  const zones = profileZones.map((z) =>
    cells.reduce((n, [k, v]) => {
      const d = Number(k.split(',')[1]) - 10
      return n + (d >= z.near && d < z.far ? v : 0)
    }, 0),
  )
  function choose(type: string | null) {
    setShot(type === shot ? null : type)
    setPin(null)
    setHover(null)
  }
  function filter(target: Side) {
    setSide(target)
    setPin(null)
    setHover(null)
    if (!groups[target].byShot.some((r) => r.type === shot)) setShot(null)
    if (groups[target].byShot.findIndex((r) => r.type === shot) >= 7) setMore(true)
  }
  const main = sample.byShot[0]
  return (
    <section
      className={base.movement}
      aria-label="Shot patterns"
      onKeyDown={(e) => {
        if (e.key === 'Escape') choose(null)
      }}
    >
      <header className={base.header}>
        <h2>Shot patterns</h2>
        <button type="button" className={base.help} aria-label="About shot patterns">
          i
          <ContextHint
            label="Shot patterns"
            text="Mix counts recorded contacts, including returns and excluding serves. Point win rate counts each point containing the selected shot once, even when the player hit it several times. A point can appear under multiple shot types. The map uses observed positions at contact. Contacts without a stroke side appear only under All shots."
          />
        </button>
        <span>
          {sample.matches} {sample.matches === 1 ? 'match' : 'matches'} · {format(sample.count)} shots
        </span>
        <div className={base.metrics} role="group" aria-label="Stroke side">
          {(['all', 'forehand', 'backhand'] as const).map((s) => (
            <button
              type="button"
              key={s}
              disabled={!groups[s].count}
              onClick={() => filter(s)}
              aria-pressed={side === s}
            >
              {s === 'all' ? 'All shots' : s === 'forehand' ? 'Forehand' : 'Backhand'}
            </button>
          ))}
        </div>
      </header>
      <div className={css.layout}>
        <div className={base.volume + ' ' + css.map}>
          <h3>{shot ? name(shot) + ' locations' : 'Shot locations'}</h3>
          {mapped ? (
            <Surface
              metric="Time on court"
              contacts
              sprints={empty}
              heat={current.heat}
              probe={{ hover, pin, setHover, setPin }}
            />
          ) : (
            <p>No tracked contacts for this selection.</p>
          )}
          {mapped > 0 && (
            <div className={css.zoneBox}>
              <div className={css.line}>
                <b>Contact zones</b>
                <span>
                  {format(mapped)} of {format(current.count)} mapped
                </span>
              </div>
              <div className={css.stack} aria-hidden="true">
                {zones.map((v, i) => (
                  <i key={i} style={{ width: percent(v, mapped), background: zoneColors[i] }} />
                ))}
              </div>
              <div className={css.zones}>
                {profileZones.map((z, i) => (
                  <div key={z.key} title={z.near + '–' + z.far + ' m from net'}>
                    <i style={{ background: zoneColors[i] }} />
                    {z.label} <b>{percent(zones[i], mapped)}</b>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className={css.list}>
          <div className={css.line}>
            <h3>Shot mix</h3>
            {shot ? (
              <button type="button" className={css.clear} onClick={() => choose(null)}>
                Clear selection ×
              </button>
            ) : (
              <span>Select a shot to map it</span>
            )}
          </div>
          <div className={css.labels}>
            <span>Shot type</span>
            <span>Count</span>
            <span>Mix</span>
            <span>Points won</span>
          </div>
          <div className={css.rows} key={side}>
            {(more ? sample.byShot : sample.byShot.slice(0, 7)).map((row) => (
              <button
                type="button"
                key={row.type}
                aria-pressed={row.type === shot}
                onClick={() => choose(row.type)}
              >
                <span className={css.type}>
                  {name(row.type)}
                  <i>
                    <i style={{ width: percent(row.count, main.count) }} />
                  </i>
                </span>
                <span>{format(row.count)}</span>
                <b>{percent(row.count, sample.count)}</b>
                <span className={css.wins}>
                  <b>{percent(row.wins, row.points)}</b>
                  <small>
                    {format(row.wins)}/{format(row.points)}
                  </small>
                </span>
              </button>
            ))}
          </div>
          {sample.byShot.length > 7 && (
            <button
              type="button"
              className={css.expand}
              aria-expanded={more}
              onClick={() => {
                if (more && sample.byShot.findIndex((r) => r.type === shot) >= 7) choose(null)
                setMore(!more)
              }}
            >
              {more ? 'Show top 7 ↑' : 'All ' + sample.byShot.length + ' shot types ↓'}
            </button>
          )}
        </div>
      </div>
      <div className={base.note}>
        <span>Win rates count each point once per shot type. Serves are excluded.</span>
      </div>
      {archive && (
        <details className={css.archive}>
          <summary>
            Scouting archive <span>Saved reports and point links</span>
          </summary>
          {archive}
        </details>
      )}
    </section>
  )
}
