'use client'
import { useState } from 'react'
import RallyCourt from './RallyCourt'
import type { Reply as Point } from '@/lib/scouting/intelligence/profile-analysis'
import css from './opponents.module.css'

const directions = [
  ['all', 'All returns'],
  ['parallel', 'Parallel'],
  ['middle', 'Middle'],
  ['cross_court', 'Cross-court'],
  ['unknown', 'Unknown'],
]
const placements = [
  ['all', 'All'],
  ['t', 'T'],
  ['middle', 'Middle'],
  ['wide', 'Wide'],
]
const flights = [
  ['all', 'All'],
  ['low', 'Low'],
  ['lob', 'Lob'],
]
const players = [
  ['all', 'All points'],
  ['Player', 'Player'],
  ['Partner', 'Partner'],
]
const lanes = ['Left', 'Middle', 'Right']
const depths = ['Net', 'Transition', 'Back court']
const label = (i: number) => depths[Math.floor(i / 3)] + ' · ' + lanes[i % 3].toLowerCase()
const losses = (rows: Point[]) => rows.filter((p) => p.lost).length
const rate = (rows: Point[]) => (rows.length ? ((100 * losses(rows)) / rows.length).toFixed(1) + '%' : '—')
const fraction = (rows: Point[]) => (rows.length ? losses(rows) + '/' + rows.length : 'No data')
function tone(rows: Point[]) {
  if (rows.length < 15) return '#ebeeeb'
  const f = losses(rows) / rows.length
  return f < 0.2
    ? '#bce3d6'
    : f < 0.25
      ? '#d7e9c9'
      : f < 0.3
        ? '#f7e7b5'
        : f < 0.35
          ? '#ffd19d'
          : f < 0.4
            ? '#ffa681'
            : '#f78671'
}
function Filter({
  title,
  options,
  value,
  change,
}: {
  title: string
  options: string[][]
  value: string
  change: (v: string) => void
}) {
  return (
    <div className={css.filter} role="group" aria-label={title}>
      <span>{title}</span>
      <div>
        {options.map(([id, text]) => (
          <button type="button" key={id} aria-pressed={value === id} onClick={() => change(id)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}
function Score({ rows }: { rows: Point[] }) {
  return (
    <span className={css.score}>
      <b>{rate(rows)}</b>
      <small>{fraction(rows)}</small>
    </span>
  )
}
function Court({
  side,
  rows,
  selected,
  onPick,
}: {
  side: string
  rows: Point[]
  selected: number | null
  onPick: (i: number) => void
}) {
  const mapped = rows.filter((p) => p.cell >= 0)
  return (
    <div className={css.side}>
      <div className={css.heading}>
        <h3>{side} serve</h3>
        <span>
          {mapped.length} of {rows.length} mapped
        </span>
      </div>
      <div className={css.courtBox}>
        <div className={css.net}>NET</div>
        <div className={css.court}>
          {Array.from({ length: 9 }, (_, i) => {
            const sub = mapped.filter((p) => p.cell === i)
            return (
              <button
                key={i}
                style={{ background: tone(sub) }}
                title={label(i) + ' · ' + fraction(sub) + ' points lost'}
                type="button"
                aria-label={side + ' serve, ' + label(i) + ', ' + fraction(sub) + ' points lost'}
                aria-pressed={selected === i}
                data-muted={selected !== null && selected !== i}
                disabled={!sub.length && selected !== i}
                onClick={() => onPick(i)}
              >
                <Score rows={sub} />
              </button>
            )
          })}
        </div>
        <div className={css.net}>BACK GLASS</div>
      </div>
      <div className={css.endings}>
        <span>Lost by the third shot</span>
        <b>{rows.filter((p) => p.early).length}</b>
        <span>Lost later in the rally</span>
        <b>{rows.filter((p) => p.lost && !p.early).length}</b>
      </div>
    </div>
  )
}
// Choose a complete combination actually observed in this zone. Partial
// records still contribute to the zone totals, but never supply a path.
function leadingPattern(rows: Point[]) {
  const patterns = new Map<string, Point[]>()
  for (const p of rows) {
    if (p.serve === 'unknown' || p.direction === 'unknown' || !p.flight || p.flight === 'unknown') continue
    const key = [p.serve, p.flight, p.direction].join('/')
    if (!patterns.has(key)) patterns.set(key, [])
    patterns.get(key)!.push(p)
  }
  return Array.from(patterns.values()).sort((a, b) => losses(b) - losses(a) || b.length - a.length)[0] ?? []
}
export default function OpponentReturns({
  points,
  initial = 'all',
  initialSide = 'left',
}: {
  points: Point[]
  initial?: string
  initialSide?: string
}) {
  const [mode, setMode] = useState('3d')
  const [side, setSide] = useState(initialSide)
  const [rank, setRank] = useState('lost')
  const [replay, setReplay] = useState(0)
  const live = mode === '3d'
  const [placement, setPlacement] = useState(initial)
  const [flight, setFlight] = useState('all')
  const [next, setNext] = useState('all')
  const [direction, setDirection] = useState('all')
  const [zone, setZone] = useState<number | null>(null)
  if (!points.length) return <p>No opponent returns were identified for this player and period.</p>
  const relevant = points.filter(
    (p) =>
      (placement === 'all' || p.serve === placement) &&
      (flight === 'all' || p.flight === flight) &&
      (next === 'all' || p.third === next),
  )
  const table = relevant.filter((p) => zone === null || p.cell === zone)
  const maps = relevant.filter((p) => direction === 'all' || p.direction === direction)
  const rows = maps.filter((p) => p.side === side)
  const groups = Array.from({ length: 9 }, (_, i) => rows.filter((p) => p.cell === i))
  const cells = groups.map((g, i) => ({
    n: g.length,
    lost: losses(g),
    color: tone(g),
    name: label(i),
    index: i,
  }))
  const leaders = cells
    .filter((c) => c.n >= (rank === 'lost' ? 1 : 15))
    .sort((a, b) => (rank === 'rate' ? b.lost / b.n - a.lost / a.n : 0) || b.lost - a.lost || b.n - a.n)
  const focus = zone ?? leaders[0]?.index ?? -1
  const active = groups[focus] ?? []
  const sample = leadingPattern(active)
  const example = sample[0] ?? null
  const hitter = sample.length && sample.every((p) => p.third === example.third) ? example.third : null
  const early = active.filter((p) => p.early).length
  const currentLabel = directions.find(([key]) => key === direction)![1]
  function clear() {
    setZone(null)
    setDirection('all')
  }
  function selectZone(i: number) {
    setZone(zone === i ? null : i)
    if (!live) setDirection('all')
  }
  function filter(set: (x: string) => void) {
    return (v: string) => {
      clear()
      set(v)
    }
  }
  const most = (side: string) => {
    const rows = table.filter((p) => p.side === side && p.direction !== 'unknown')
    const groups = directions
      .slice(1, 4)
      .map(([id, name]) => ({ name, rows: rows.filter((p) => p.direction === id) }))
    const max = Math.max(...groups.map((x) => losses(x.rows)))
    const best = groups.filter((x) => losses(x.rows) === max)
    return max ? best.map((x) => x.name).join(' / ') + ' · ' + max + (best.length > 1 ? ' each' : '') : '—'
  }
  return (
    <div
      className={css.box}
      onKeyDown={(e) => {
        if (e.key === 'Escape') clear()
      }}
    >
      <div className={css.filters}>
        <Filter
          title="Serve placement"
          options={placements}
          value={placement}
          change={filter(setPlacement)}
        />
        <Filter title="Return type" options={flights} value={flight} change={filter(setFlight)} />
        <Filter title="Third shot by" options={players} value={next} change={filter(setNext)} />
        <div className={css.viewMode}>
          <Filter
            title="Court display"
            options={[
              ['3d', '3D court'],
              ['zones', 'Compare zones'],
            ]}
            value={mode}
            change={setMode}
          />
        </div>
      </div>
      <div className={css.title}>
        <div>
          <h3>Where the serving pair lost points</h3>
          <p>
            Colours show the final point loss rate by third-shot position.
            {live ? ' Ball paths are illustrative.' : ''}
          </p>
        </div>
        <div className={css.legend}>
          Lower loss rate <i /> Higher
        </div>
      </div>
      <div className={live ? css.three : css.comparison}>
        {live ? (
          <div className={css.live}>
            <div className={css.toolbar}>
              <Filter
                title="Serve side"
                options={[
                  ['left', 'Left serve'],
                  ['right', 'Right serve'],
                ]}
                value={side}
                change={(v) => {
                  setZone(null)
                  setSide(v)
                }}
              />
              <div className={css.tools}>
                <span className={css.meta}>
                  {rows.filter((p) => p.cell >= 0).length} of {rows.length} mapped
                </span>
                <button type="button" disabled={!example} onClick={() => setReplay((n) => n + 1)}>
                  ↻ Replay
                </button>
              </div>
            </div>
            <RallyCourt
              side={side === 'left' ? -1 : 1}
              cells={cells}
              example={example}
              selected={focus}
              onPick={selectZone}
              replay={replay}
            />
            <div className={css.access}>
              {cells
                .filter((c) => c.n)
                .map((c) => (
                  <button
                    type="button"
                    key={c.index}
                    aria-pressed={zone === c.index}
                    onClick={() => selectZone(c.index)}
                  >
                    {c.name}, {c.lost} of {c.n} lost
                  </button>
                ))}
            </div>
            <div className={css.detail} aria-live="polite">
              {example ? (
                <>
                  <div className={css.path}>
                    <span>
                      <i />
                      {placements.find(([id]) => id === example.serve)?.[1]} serve
                    </span>
                    <span>
                      <i />
                      {example.flight === 'lob' ? 'Lob' : 'Low'}{' '}
                      {directions.find(([id]) => id === example.direction)?.[1].toLowerCase()} return
                    </span>
                    <span>
                      {hitter && hitter !== 'none' ? hitter + ' · ' : ''}
                      {label(focus)}
                    </span>
                  </div>
                  <span className={css.small}>{fraction(sample)} lost on this pattern</span>
                </>
              ) : (
                <span className={css.small}>
                  {focus < 0
                    ? 'Select a mapped zone to explore returns.'
                    : 'No complete serve and return path recorded here.'}
                </span>
              )}
            </div>
          </div>
        ) : (
          <Court
            side="Left"
            rows={maps.filter((p) => p.side === 'left')}
            selected={zone}
            onPick={selectZone}
          />
        )}
        <div className={css.table}>
          <div className={css.context}>
            <b>{zone === null ? currentLabel : label(zone)}</b>
            {zone !== null || direction !== 'all' ? (
              <button type="button" onClick={clear}>
                Clear ×
              </button>
            ) : (
              <span>
                {table.filter((p) => p.direction !== 'unknown').length}/{table.length} directions known
              </span>
            )}
          </div>
          <div className={css.columns}>
            <span>Return direction</span>
            <span>Left serve</span>
            <span>Right serve</span>
          </div>
          {directions.map(([id, text]) => {
            const subset = table.filter((p) => id === 'all' || p.direction === id)
            return (
              <button
                type="button"
                key={id}
                className={css.row}
                aria-pressed={direction === id}
                onClick={() => {
                  setZone(null)
                  setDirection(id === direction ? 'all' : id)
                }}
              >
                <span>{text}</span>
                <Score rows={subset.filter((p) => p.side === 'left')} />
                <Score rows={subset.filter((p) => p.side === 'right')} />
              </button>
            )
          })}
          {live ? (
            <div className={css.summary} aria-live="polite">
              <div className={css.choices}>
                <button
                  type="button"
                  aria-pressed={zone === null && rank === 'lost'}
                  onClick={() => {
                    setZone(null)
                    setRank('lost')
                  }}
                >
                  Most losses
                </button>
                <button
                  type="button"
                  aria-pressed={zone === null && rank === 'rate'}
                  onClick={() => {
                    setZone(null)
                    setRank('rate')
                  }}
                >
                  Highest rate · 15+
                </button>
              </div>
              {active.length ? (
                <>
                  <div className={css.stat}>
                    {label(focus)}
                    <b>{rate(active)} lost</b>
                  </div>
                  <div>
                    <strong>{fraction(active)} points lost</strong>
                    {active.length < 15 ? 'Small sample' : null}
                  </div>
                  <div>
                    {early} by the third shot · {losses(active) - early} later in the rally
                  </div>
                </>
              ) : (
                <div>
                  {rank === 'rate' && rows.some((p) => p.cell >= 0)
                    ? 'No zone has 15 points. Select a zone to inspect a smaller sample.'
                    : 'No mapped points for these filters.'}
                </div>
              )}
            </div>
          ) : (
            <div className={css.summary} aria-live="polite">
              <b>Most losses by known direction</b>
              <div>
                Left serve <strong>{most('left')}</strong>
              </div>
              <div>
                Right serve <strong>{most('right')}</strong>
              </div>
            </div>
          )}
        </div>
        {!live && (
          <Court
            side="Right"
            rows={maps.filter((p) => p.side === 'right')}
            selected={zone}
            onPick={selectZone}
          />
        )}
      </div>
      <div className={css.hint}>
        {live
          ? 'Select a return direction or zone. The replay shows the recorded pattern with the most losses in that zone.'
          : 'Select a return direction to filter both courts, or a square to compare directions there.'}{' '}
        Counts show losses / points. Grey zones have fewer than 15 points.
      </div>
    </div>
  )
}
