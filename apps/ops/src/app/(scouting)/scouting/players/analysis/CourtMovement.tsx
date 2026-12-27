'use client'
import { useId, useState, useMemo, type KeyboardEvent } from 'react'
import {
  courtGrid,
  type CourtData,
  type Metric,
  type Grid,
} from '@/app/(scouting)/scouting/[id]/report/view/court-density'
import RoleCourts, { DistributionCourt, zoneColors } from './RoleCourts'
import { zoneShares } from '@/app/(scouting)/scouting/[id]/report/view/CourtZoneMap'
import { profileZones as MOVEMENT_ZONES } from './profile-zones.mjs'
import Surface from './MovementSurface'
import type { Analysis } from '@/lib/scouting/intelligence/profile-analysis'
import { mappedTime, totalTime } from './movementDuration'
import ContextHint from '@/components/ContextHint'
import css from './analysis.module.css'

const metrics: Metric[] = ['Time on court', 'Sprint starts', 'Sprint length', 'Acceleration', 'Braking']
function zoneFor(cell: number | null) {
  if (cell === null) return null
  return MOVEMENT_ZONES.findIndex(({ near, far }) => cell >= near * 10 && cell < far * 10)
}
const ramp = [
  [225, 241, 249],
  [114, 208, 223],
  [65, 193, 181],
  [146, 216, 130],
  [255, 222, 102],
  [255, 152, 69],
  [246, 82, 52],
]
function color(v: number) {
  const k = v * (ramp.length - 1),
    i = Math.min(Math.floor(k), ramp.length - 2)
  return 'rgb(' + ramp[i].map((c, j) => Math.round(c + (ramp[i + 1][j] - c) * (k - i))).join(',') + ')'
}
function value(grid: Grid, index: number) {
  const cell = grid.cells[index]
  if (!cell?.count) return 'No data'
  if (grid.metric === 'Time on court') return mappedTime(cell.value)
  if (grid.metric === 'Sprint starts') return cell.count + ' start' + (cell.count === 1 ? '' : 's')
  return cell.value.toFixed(1) + (grid.metric === 'Sprint length' ? ' m' : ' m/s²')
}
function zone(i: number, n: number) {
  const size = 10 / n,
    x = (i % n) * size,
    y = Math.floor(i / n) * size
  return x + '–' + (x + size) + ' m from left · ' + y + '–' + (y + size) + ' m from net'
}
function detail(grid: Grid, i: number, source: CourtData, time: number) {
  const c = grid.cells[i]
  if (!c?.count) return 'No observations'
  if (grid.metric === 'Time on court') return ((c.value / time) * 100).toFixed(1) + '% of mapped time'
  if (grid.metric === 'Sprint starts')
    return ((c.count / source.sprints.length) * 100).toFixed(1) + '% of starts'
  if (grid.metric === 'Sprint length') return 'Average of ' + c.count + ' sprint' + (c.count === 1 ? '' : 's')
  return grid.metric === 'Acceleration' ? 'Peak speed gain' : 'Peak speed loss'
}

export default function CourtMovement({ raw }: { raw: Analysis['movement'] }) {
  const source = raw
  const time = Object.values(source.heat).reduce((a, b) => a + b, 0)
  const { seconds, entries } = raw.zones
  const { percentages } = zoneShares(seconds)

  const timeCells = courtGrid('Time on court', source).cells
  const zonePeaks = MOVEMENT_ZONES.map(({ near, far }) =>
    timeCells.reduce(
      (best, c, i) => (i >= near * 10 && i < far * 10 && c.value > timeCells[best].value ? i : best),
      near * 10,
    ),
  )

  const [compare, setCompare] = useState(true)
  const [metric, setMetric] = useState<Metric>('Time on court')
  const [showZones, setZones] = useState(true)
  const timing = metric === 'Time on court'
  const distribution = timing && showZones
  const [hover, setHover] = useState<number | null>(null)
  const [pin, setPin] = useState<number | null>(null)
  const id = useId().replace(/:/g, '')
  const grid = useMemo(() => courtGrid(metric, source), [metric, source])
  const { n, cells, max, peak } = grid
  const active = pin ?? hover ?? peak,
    size = 200 / n
  const selectedZone = zoneFor(pin)
  const activeZone = selectedZone ?? zoneFor(hover)
  function hoverZone(index: number | null) {
    setHover(index === null ? null : zonePeaks[index])
  }
  function pinZone(index: number) {
    setPin(selectedZone === index ? null : zonePeaks[index])
    setHover(null)
  }
  function move(e: KeyboardEvent) {
    const shift: Record<string, number> = { ArrowUp: -n, ArrowDown: n, ArrowRight: 1, ArrowLeft: -1 }
    if (e.key === 'Home' || e.key === 'Escape') {
      setPin(null)
      setHover(null)
      return
    }
    const delta = shift[e.key]
    if (!delta) return
    e.preventDefault()
    const next = active + delta
    if (
      next >= 0 &&
      next < cells.length &&
      (Math.abs(delta) > 1 || Math.floor(active / n) === Math.floor(next / n))
    )
      setPin(next)
  }
  return (
    <section
      className={css.movement}
      aria-label="Court movement"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setHover(null)
          setPin(null)
        }
      }}
    >
      <header className={css.header}>
        <h2>Court movement</h2>
        <button type="button" className={css.help} aria-label="About court movement">
          i
          <ContextHint
            label="Court movement"
            text={
              compare
                ? 'Positions are for the selected player. The pair split uses the serving team. Player only uses points where the selected player served or hit the return. Only complete observed tracking samples inside timed points count. Time is grouped by depth from the net. Tracking gaps reset entries.'
                : 'These estimates combine observed positions from tracked match details. Both ends are rotated to the player’s perspective. Mapped time excludes gaps, inferred positions and locations outside the court. It includes observed time between rallies. Each map uses the same scale for the selected metric. Select a square to see its value.'
            }
          />
        </button>
        <span>
          {raw.matches} {raw.matches === 1 ? 'match' : 'matches'} ·{' '}
          {compare ? 'Tracked points' : totalTime(time) + ' mapped'}
        </span>
        <div role="group" aria-label="Movement metric" className={css.metrics}>
          <button type="button" aria-pressed={compare} onClick={() => setCompare(true)}>
            Serve vs return
          </button>
          {metrics.map((m) => (
            <button
              type="button"
              aria-pressed={!compare && metric === m}
              key={m}
              onClick={() => {
                setCompare(false)
                setMetric(m)
                setPin(null)
                setHover(null)
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </header>
      {compare ? (
        <RoleCourts data={raw} />
      ) : (
        <>
          <div className={css.maps}>
            <div className={css.volume}>
              <h3>3D density</h3>
              <Surface {...source} metric={metric} probe={{ pin, hover, setPin, setHover }} />
            </div>
            <div className={css.plan}>
              {timing ? (
                <div className={css.zoneControls}>
                  <div className={css.metrics} role="group" aria-label="Time on court view">
                    {['Court distribution', 'Heatmap'].map((name, i) => (
                      <button
                        type="button"
                        key={name}
                        aria-pressed={distribution === (i === 0)}
                        onClick={() => {
                          setZones(i === 0)
                          setHover(null)
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  {distribution && (
                    <button type="button" className={css.help} aria-label="About court distribution">
                      i
                      <ContextHint
                        label="Court distribution"
                        text="Time and percentages use distance from the net, including positions beyond the sidelines when depth is known. Each estimated entry requires a crossing followed by at least 0.5 seconds in the new zone. The first sighting after a gap never counts as an entry. Select a zone to locate its busiest square on the 3D court."
                      />
                    </button>
                  )}
                </div>
              ) : (
                <div className={css.mapHeading}>
                  <h3>Heatmap</h3>
                  <span>
                    {pin === null ? (
                      hover === null ? (
                        'Peak area'
                      ) : (
                        'Select to pin'
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPin(null)
                          setHover(null)
                        }}
                      >
                        Clear selection ×
                      </button>
                    )}
                  </span>
                </div>
              )}
              {distribution ? (
                <div className={css.zonePanel}>
                  <div className={css.zoneCourt}>
                    <span>NET</span>
                    <DistributionCourt
                      name="Player"
                      seconds={seconds}
                      percentages={percentages}
                      active={activeZone}
                      pinned={selectedZone}
                      onHover={hoverZone}
                      onPin={pinZone}
                    />
                    <span>BACK GLASS</span>
                  </div>
                  <div className={css.zoneTable}>
                    <div className={css.zoneLabels}>
                      <span>Zone · from net</span>
                      <span>Time</span>
                      <span>Est. entries</span>
                    </div>
                    {MOVEMENT_ZONES.map(({ key, label, near, far }, i) => (
                      <button
                        type="button"
                        key={key}
                        aria-pressed={selectedZone === i}
                        data-active={activeZone === i}
                        onPointerEnter={(e) => {
                          if (e.pointerType === 'mouse') hoverZone(i)
                        }}
                        onPointerLeave={() => hoverZone(null)}
                        onFocus={() => hoverZone(i)}
                        onBlur={() => hoverZone(null)}
                        onClick={() => pinZone(i)}
                      >
                        <span>
                          <i style={{ background: zoneColors[i] }} />
                          {label}{' '}
                          <small>
                            {near}–{far} m
                          </small>
                        </span>
                        <span>{totalTime(seconds[i])}</span>
                        <b>{entries[i].toLocaleString('en')}</b>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={css.heatPanel}>
                  <div className={css.flat}>
                    <svg
                      viewBox="0 0 230 246"
                      role="img"
                      tabIndex={0}
                      aria-label={
                        metric + ' heatmap. Use arrow keys to inspect an area. Escape clears selection.'
                      }
                      onKeyDown={move}
                      onPointerLeave={() => setHover(null)}
                    >
                      <defs>
                        <clipPath id={id + 'court'}>
                          <rect x="15" y="23" width="200" height="200" />
                        </clipPath>
                        <filter id={id + 'blend'} colorInterpolationFilters="sRGB">
                          <feGaussianBlur stdDeviation={size * 0.21} />
                        </filter>
                      </defs>
                      <text x="115" y="13" textAnchor="middle">
                        NET
                      </text>
                      <g clipPath={'url(#' + id + 'court)'}>
                        <g key={metric} className={css.tiles} filter={'url(#' + id + 'blend)'}>
                          {cells.map((c, i) => (
                            <rect
                              key={i}
                              x={15 + (i % n) * size}
                              y={23 + Math.floor(i / n) * size}
                              width={size + 0.45}
                              height={size + 0.45}
                              fill={c.count ? color(c.value / max) : '#e9eff1'}
                            />
                          ))}
                        </g>
                      </g>
                      <path d="M15 163H215M115 23V163" stroke="white" strokeWidth="1.7" fill="none" />
                      <rect x="15" y="23" width="200" height="200" fill="none" stroke="#427678" />
                      <path d="M12 23H218" stroke="#123f40" strokeWidth="3" />
                      <text x="115" y="239" textAnchor="middle">
                        BACK GLASS
                      </text>
                      {cells.map((_, i) => (
                        <rect
                          key={i}
                          x={15 + (i % n) * size}
                          y={23 + Math.floor(i / n) * size}
                          width={size}
                          height={size}
                          fill="transparent"
                          onPointerEnter={(e) => {
                            if (e.pointerType === 'mouse') setHover(i)
                          }}
                          onClick={() => {
                            setPin(pin === i ? null : i)
                            setHover(null)
                          }}
                        />
                      ))}
                      <rect
                        x={15 + (active % n) * size}
                        y={23 + Math.floor(active / n) * size}
                        width={size}
                        height={size}
                        fill="none"
                        pointerEvents="none"
                        stroke="#163537"
                        strokeWidth="1.6"
                        rx="2"
                      />
                    </svg>
                  </div>
                  <div className={css.readout} aria-live="polite">
                    <div>
                      <b>{value(grid, active)}</b>
                      <span>{detail(grid, active, source, time)}</span>
                    </div>
                    <span>{zone(active, n)}</span>
                    {timing && pin !== null && (
                      <button
                        type="button"
                        className={css.unpin}
                        onClick={() => {
                          setPin(null)
                          setHover(null)
                        }}
                      >
                        Clear selection ×
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className={css.note}>
            <span>
              {distribution
                ? 'Select a zone to highlight its busiest square · Entries require a 0.5 s stay'
                : 'Both ends combined · Facing the net · ' + 10 / n + ' × ' + 10 / n + ' m cells'}
            </span>
            <span>Lab Vision estimates</span>
          </div>
        </>
      )}
    </section>
  )
}
