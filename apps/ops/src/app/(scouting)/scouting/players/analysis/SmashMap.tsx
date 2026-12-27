'use client'
import { useEffect, useMemo, useState } from 'react'
import { minimum, percent, stats, extremes, type Attempt, type Zone } from './smashStats'
import SmashCourt from './SmashCourt'
import css from './shotmap.module.css'

const categories = [
  { id: 'winner', label: 'Winner', color: '#d6fa56' },
  { id: 'created', label: 'Opponent error', color: '#70ddf7' },
  { id: 'continued', label: 'In play', color: '#ff9965' },
  { id: 'counter', label: 'Counter-winner', color: '#c6a4ff' },
  { id: 'error', label: 'Smash error', color: '#ff577d' },
]
const byResult = Object.fromEntries(categories.map((c) => [c.id, c]))
const kindLabel: Record<string, string> = { power: 'Power', x3: 'X3', soft: 'Soft', unknown: 'Unclassified' }
type Props = {
  rows: Attempt[]
  zones: Zone[]
  ranked: Zone[]
  current: Zone | null
  pick: (i: number) => void
}

export default function SmashMap({ rows, zones, ranked, current, pick }: Props) {
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<Attempt | null>(null)
  const [playing, setPlaying] = useState(false)
  const [guides, setGuides] = useState(true)
  const [preview, setPreview] = useState<number | null>(null)
  const mapped = useMemo(() => rows.filter((p) => p.cell >= 0), [rows])
  const base = stats(mapped)
  const available = useMemo(() => mapped.filter((p) => !current || p.cell === current.i), [mapped, current])
  const list = useMemo(() => available.filter((p) => !filter || p.result === filter), [available, filter])
  const [high, low] = extremes(ranked)
  const focus = selected && list.includes(selected) ? selected : list[0]
  const index = list.indexOf(focus)
  const dots = useMemo(
    () =>
      list.map((p, i) => ({
        x: p.x!,
        depth: p.depth!,
        color: byResult[p.result].color,
        zone: p.cell,
        title:
          '#' +
          (i + 1) +
          ' · ' +
          byResult[p.result].label +
          ' · ' +
          p.depth!.toFixed(1) +
          ' m · Pt ' +
          p.point,
      })),
    [list],
  )
  function select(i: number) {
    setPlaying(false)
    setSelected(list[(i + list.length) % list.length])
  }
  function changeZone(i: number) {
    setPlaying(false)
    setFilter('')
    setSelected(null)
    setPreview(null)
    pick(i)
  }
  useEffect(() => {
    if (!playing) return
    const id = window.setTimeout(
      () => {
        if (index === list.length - 1) setPlaying(false)
        else setSelected(list[index + 1])
      },
      list.length > 100 ? 360 : 680,
    )
    return () => clearTimeout(id)
  }, [playing, index, list])
  if (!focus) return <p>No tracked smashes in this selection.</p>
  const result = byResult[focus.result]
  const compared = current ?? base
  return (
    <div className={css.layout}>
      <div>
        <div className={css.head}>
          <h3>{current ? current.name : 'Smash locations'}</h3>
          {current ? (
            <button type="button" className={css.clear} onClick={() => changeZone(current.i)}>
              All zones ×
            </button>
          ) : (
            <span>
              {mapped.length} of {rows.length} mapped
            </span>
          )}
        </div>
        <SmashCourt
          dots={dots}
          index={index}
          playing={playing}
          pick={select}
          guides={guides && high ? [high, low] : []}
          highlight={preview ?? current?.i ?? null}
          changeZone={changeZone}
          toggle={high ? () => setGuides((on) => !on) : null}
        />
        <div className={css.scrub}>
          <button
            type="button"
            aria-label="Previous smash"
            disabled={list.length < 2}
            onClick={() => select(index - 1)}
          >
            ←
          </button>
          <button
            type="button"
            aria-pressed={playing}
            disabled={list.length < 2}
            onClick={() => {
              if (playing) {
                setPlaying(false)
                return
              }
              if (!selected || index === list.length - 1) setSelected(list[0])
              setPlaying(true)
            }}
          >
            {playing ? 'Ⅱ Pause' : '▶ Series'}
          </button>
          <button
            type="button"
            aria-label="Next smash"
            disabled={list.length < 2}
            onClick={() => select(index + 1)}
          >
            →
          </button>
          <input
            aria-label="Selected smash"
            type="range"
            min={1}
            max={list.length}
            value={index + 1}
            onChange={(e) => select(Number(e.target.value) - 1)}
          />
          <span>
            {index + 1} / {list.length}
          </span>
        </div>
        <div className={css.outcomes} role="group" aria-label="Filter markers by outcome">
          {categories.map((c) => {
            const count = available.filter((p) => p.result === c.id).length
            return (
              <button
                type="button"
                key={c.id}
                disabled={!count}
                aria-pressed={filter === c.id}
                onClick={() => {
                  setPlaying(false)
                  setSelected(null)
                  setFilter(filter === c.id ? '' : c.id)
                }}
              >
                <i style={{ background: c.color }} />
                {c.label} <b>{count}</b>
              </button>
            )
          })}
        </div>
        {filter && (
          <p className={css.note}>Showing {list.length} markers. Conversion rates include all outcomes.</p>
        )}
      </div>
      <div className={css.detail}>
        <div className={css.head}>
          <h3>Conversion by zone</h3>
          <span>{minimum}+ attempts per zone</span>
        </div>
        <div className={css.summary}>
          <strong>{percent(compared.made, compared.n)}</strong>
          <div>
            <b>{current ? current.name : 'All mapped smashes'}</b>
            <span>
              {compared.made} of {compared.n} converted{compared.n < minimum ? ' · Small sample' : ''}
            </span>
          </div>
        </div>
        <div className={css.ranking}>
          {ranked.map((z) => (
            <button
              type="button"
              key={z.i}
              aria-pressed={current?.i === z.i}
              data-rank={z === high ? 'high' : z === low ? 'low' : ''}
              onClick={() => changeZone(z.i)}
              onPointerEnter={() => setPreview(z.i)}
              onPointerLeave={() => setPreview(null)}
              onFocus={() => setPreview(z.i)}
              onBlur={() => setPreview(null)}
            >
              <span>{z.name}</span>
              <span className={css.track}>
                <i style={{ width: percent(z.made, z.n) }} />
                <em style={{ left: percent(base.made, base.n) }} />
              </span>
              <small>
                {z.made}/{z.n}
              </small>
              <b>{percent(z.made, z.n)}</b>
            </button>
          ))}
        </div>
        {high ? (
          <div className={css.key}>
            <span>
              <i /> Mapped average · {percent(base.made, base.n)}
            </span>
            <span>Select a zone to isolate it</span>
          </div>
        ) : (
          <p className={css.note}>Ranking needs two zones with at least {minimum} attempts each.</p>
        )}
        <div className={css.caption} aria-live={playing ? 'off' : 'polite'}>
          <div>
            <b>
              <i style={{ background: result.color }} />
              {result.label}
            </b>
            <strong>Point {focus.won ? 'won' : 'lost'}</strong>
          </div>
          <div>
            {focus.stage} · Point {focus.point} · Contact {focus.contact}
          </div>
          <div>
            {kindLabel[focus.kind]} · {zones[focus.cell].name} · {focus.depth!.toFixed(1)} m from net
          </div>
        </div>
      </div>
    </div>
  )
}
