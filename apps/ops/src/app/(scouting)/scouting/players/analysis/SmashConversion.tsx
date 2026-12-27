'use client'
import { minimum, percent, stats, extremes } from './smashStats'
import SmashMap from './SmashMap'
import { useState, useEffect } from 'react'
import type { Attempt } from './smashStats'
import { profileZones } from './profile-zones.mjs'
import css from './smash.module.css'

export const smashHelp =
  'Every tagged smash counts as an attempt, including repeats in one rally. A conversion is a direct winner or an opponent error credited to the smash on the next shot. Point win rate counts each distinct rally once. Positions use published match-detail contact positions, facing the net. The season map includes tracked positions only. The zone analysis total includes unmapped attempts. The guides compare zones with at least 15 attempts each. Outcome filters only change the visible markers. Coverage varies by match.'
const lanes = ['Left', 'Middle', 'Right']
const types = [
  ['all', 'All smashes'],
  ['power', 'Power'],
  ['x3', 'X3'],
  ['soft', 'Soft'],
  ['unknown', 'Unclassified'],
]
function tone(rate: number) {
  return rate >= 0.8
    ? '#bef461'
    : rate >= 0.7
      ? '#8fdfb5'
      : rate >= 0.6
        ? '#5dc5ac'
        : rate >= 0.5
          ? '#35978c'
          : '#216e68'
}
export default function SmashConversion({ attempts }: { attempts: Attempt[] }) {
  const [view, setView] = useState('map')
  const [kind, setKind] = useState('all')
  const [zone, setZone] = useState<number | null>(null)
  useEffect(() => {
    const read = () => {
      setView(location.hash === '#smash-zones' ? 'zones' : 'map')
      setKind('all')
      setZone(null)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  if (!attempts.length) return <p>No smash contacts tagged for this player and period.</p>
  const source = attempts
  const rows = source.filter((p) => kind === 'all' || p.kind === kind)
  const zones = Array.from({ length: 9 }, (_, i) => ({
    i,
    name: profileZones[Math.floor(i / 3)].label + ' · ' + lanes[i % 3].toLowerCase(),
    ...stats(rows.filter((p) => p.cell === i)),
  }))
  const mapped = zones.reduce((n, z) => n + z.n, 0)
  const ranked = zones.filter((z) => z.n >= minimum).sort((a, b) => b.rate - a.rate || b.n - a.n)
  const [best] = extremes(ranked)
  const current = zone === null ? null : zones[zone]
  const s = current ?? stats(rows)
  const steps = [
    { label: 'Attempts', value: s.n, detail: 'Recorded smashes' },
    {
      label: 'Converted',
      value: s.made,
      detail:
        s.winners +
        (s.winners === 1 ? ' winner + ' : ' winners + ') +
        s.errors +
        (s.errors === 1 ? ' opponent error' : ' opponent errors'),
    },
    { label: 'Direct winners', value: s.winners, detail: percent(s.winners, s.n) + ' of attempts' },
  ]
  function pick(i: number) {
    setZone(zone === i ? null : i)
  }
  return (
    <div
      className={css.card}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setZone(null)
      }}
    >
      <div className={css.top}>
        <div className={css.filters + ' ' + css.mode} role="group" aria-label="Smash view">
          {[
            ['map', 'Shot map'],
            ['zones', 'Zone analysis'],
          ].map(([key, title]) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              onClick={() => {
                setView(key)
                window.history.replaceState(null, '', key === 'zones' ? '#smash-zones' : '#smash-conversion')
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <div className={css.filters} role="group" aria-label="Smash type">
          {types
            .filter(([k]) => k === 'all' || source.some((p) => p.kind === k))
            .map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={kind === key}
                onClick={() => {
                  setKind(key)
                  setZone(null)
                }}
              >
                {label}{' '}
                <span>{key === 'all' ? source.length : source.filter((p) => p.kind === key).length}</span>
              </button>
            ))}
        </div>
      </div>
      {!mapped && <p>No verified positions for these attempts. The funnel includes all tagged smashes.</p>}
      {view !== 'zones' && mapped > 0 ? (
        <SmashMap key={kind} rows={rows} zones={zones} ranked={ranked} current={current} pick={pick} />
      ) : (
        <>
          <div className={css.zoneHead}>
            {best ? (
              <button
                className={css.best}
                type="button"
                onClick={() => pick(best.i)}
                aria-pressed={zone === best.i}
              >
                <span>Best zone · {minimum}+ attempts</span>
                <strong>{best.name}</strong>
                <b>{percent(best.made, best.n)}</b>
                <span aria-hidden="true">↗</span>
              </button>
            ) : (
              <span>Ranking needs two different rates with at least {minimum} attempts per zone.</span>
            )}
          </div>
          <div className={css.layout}>
            <div>
              <div className={css.heading}>
                <h3>Conversion by contact zone</h3>
                <span>
                  {mapped} of {rows.length} mapped
                </span>
              </div>
              <div className={css.scene}>
                <div className={css.frame}>
                  <div className={css.lanes}>
                    {lanes.map((l) => (
                      <span key={l}>{l}</span>
                    ))}
                  </div>
                  <div className={css.depths}>
                    {profileZones.map((z) => (
                      <div key={z.key}>
                        <b>{z.label}</b>
                        <span>
                          {z.near}–{z.far} m
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className={css.court} role="group" aria-label="Smash contact zones">
                    {zones.map((z) => (
                      <button
                        key={z.i}
                        type="button"
                        aria-pressed={zone === z.i}
                        disabled={!z.n}
                        data-small={z.n < minimum}
                        data-dark={z.rate < 0.6 || z.n < minimum}
                        data-best={best?.i === z.i}
                        style={{ backgroundColor: z.n >= minimum ? tone(z.rate) : undefined }}
                        title={z.name + ' · ' + z.made + ' of ' + z.n + ' converted'}
                        aria-label={z.name + ', ' + z.made + ' of ' + z.n + ' converted'}
                        onClick={() => pick(z.i)}
                      >
                        <b>{z.n >= minimum || zone === z.i ? percent(z.made, z.n) : z.n ? '—' : '·'}</b>
                        <span>{z.n ? z.made + ' / ' + z.n : 'No data'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className={css.legend}>
                <span>
                  Lower <i /> Higher
                </span>
                <span>
                  <em /> Under {minimum} attempts
                </span>
              </div>
            </div>
            <div className={css.funnel} aria-live="polite">
              <div className={css.heading}>
                <h3>{current ? current.name : 'All zones'}</h3>
                {current ? (
                  <button type="button" onClick={() => setZone(null)}>
                    Clear zone ×
                  </button>
                ) : (
                  <span>Select a zone to explore</span>
                )}
              </div>
              <div className={css.rate}>
                <strong>{percent(s.made, s.n)}</strong>
                <div>
                  <b>Smash effectiveness</b>
                  <span>
                    {s.made} of {s.n} converted{s.n < minimum ? ' · Small sample' : ''}
                  </span>
                </div>
              </div>
              <div className={css.steps}>
                {steps.map(({ label, value, detail }) => (
                  <div key={label}>
                    <div className={css.caption}>
                      <b>{label}</b>
                      <span>{detail}</span>
                      <strong>{value}</strong>
                    </div>
                    <div className={css.track}>
                      <div style={{ width: percent(value, s.n) }}>
                        <i />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className={css.rallies}>
                <div className={css.heading}>
                  <h3>Points won</h3>
                  <b>
                    {s.won} / {s.points} <strong>{percent(s.won, s.points)}</strong>
                  </b>
                </div>
                <p>Includes rallies won later. Each point counts once, even with multiple smashes.</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
