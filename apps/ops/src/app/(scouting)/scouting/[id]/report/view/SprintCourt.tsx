'use client'
import { useId, useMemo, useState, useRef, useLayoutEffect } from 'react'
import { playerSidePoint } from '@/lib/scouting/court-orientation'
import type { Sprint } from '@/lib/scouting/movement-efforts'
import { waveTime } from './MovementWave'
import { useCourtView, CourtZoom, courtContext, type CameraRef } from './CourtView'
import { startCell, courtProjection, drawCourt, defaultCamera } from './court-density'
import './sprint-court.css'

const directions = [
  'Toward net',
  'Diagonal toward net',
  'Lateral',
  'Diagonal toward back glass',
  'Toward back glass',
]
function route(s: Sprint, project: ReturnType<typeof courtProjection>['project']) {
  let clipped = false
  const points = (s.path?.length ? s.path : [s.from, s.to]).map((p) => {
    const [x, y] = playerSidePoint(p, s.from[1] < 10)
    if (x < 0 || x > 10 || y < 10 || y > 20) clipped = true
    return project(x / 10, (y - 10) / 10)
  })
  return {
    s,
    d: 'M' + points.map((pt) => pt.join(' ')).join('L'),
    from: points[0],
    end: points[points.length - 1],
    centre: points[Math.floor(points.length / 2)],
    clipped,
  }
}
type Props = {
  sharedCamera?: CameraRef
  sprints: Sprint[]
  visible: Sprint[]
  filtered: boolean
  clear: () => void
}
export default function SprintCourt({ sprints, visible, filtered, clear, sharedCamera }: Props) {
  const id = 'sprint' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const [direction, setDirection] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [pin, setPin] = useState<number | null>(null)
  const floor = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const { camera, invalidateRef, controls, handlers } = useCourtView({
    sharedCamera,
    clearHover: () => setHover(null),
    onReset: () => select(null),
    onTap: (target) => {
      const run = target instanceof Element ? target.getAttribute('data-run') : null
      select(run === null || Number(run) === pin ? null : Number(run))
    },
  })
  const [{ w, h, view }, setFrame] = useState({ w: 480, h: 360, view: defaultCamera })
  useLayoutEffect(() => {
    const canvas = floor.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (w && h) setFrame({ w, h, view: camera.current })
    }
    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        update()
      })
    }
    invalidateRef.current = schedule
    const observer = new ResizeObserver(schedule)
    observer.observe(canvas)
    update()
    return () => {
      invalidateRef.current = null
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [camera, invalidateRef])
  // A single projection keeps the net, measured routes, and interactive hit areas aligned.
  const { project } = useMemo(() => courtProjection(w, h, view), [w, h, view])
  useLayoutEffect(() => {
    if (!floor.current || !front.current || typeof ResizeObserver === 'undefined') return
    const ctx = courtContext(floor.current, w, h),
      overlay = courtContext(front.current, w, h)
    if (ctx && overlay) drawCourt(ctx, w, h, null, view, 0, overlay)
  }, [w, h, view])
  const corners = [project(0, 0), project(1, 0), project(1, 1), project(0, 1)]
  const paths = useMemo(
    () => visible.filter((s) => !direction || s.direction === direction).map((s) => route(s, project)),
    [direction, visible, project],
  )
  const clipped = paths.filter((p) => p.clipped).length
  const index = hover ?? pin
  const chosen = index == null ? undefined : paths[index]
  const active = chosen?.s
  const number = active ? sprints.indexOf(active) + 1 : 0
  const cell = active ? startCell(active) : -1
  const group = cell < 0 ? [] : sprints.filter((s) => startCell(s) === cell)
  const mean = group.length ? group.reduce((sum, s) => sum + s.distance, 0) / group.length : 0
  // Compare the displayed tenths so the text agrees with the two labelled bars.
  const difference = active ? (Math.round(active.distance * 10) - Math.round(mean * 10)) / 10 : 0
  const longest = paths.reduce((a, p, i) => (p.s.distance > paths[a].s.distance ? i : a), 0)
  const max = paths[longest]?.s.distance ?? 0
  const total = paths.reduce((sum, p) => sum + p.s.distance, 0)
  const peak = Math.max(0, ...paths.map((p) => p.s.peak))
  const select = (i: number | null) => {
    setPreview(null)
    setHover(null)
    setPin(i)
  }
  function runAt(input: HTMLInputElement, x: number) {
    const { left, width } = input.getBoundingClientRect()
    return Math.max(0, Math.min(paths.length - 1, Math.floor(((x - left) * paths.length) / width)))
  }
  return (
    <div className="sc-card">
      <div className="sc-body">
        <div className="sc-pitch">
          <div className="sc-tools">
            <span id={id + 'hint'} title="Shift + drag to move">
              Drag to rotate & tilt
            </span>
            <CourtZoom {...controls} />
          </div>
          <div className="sc-stage">
            <canvas ref={floor} aria-hidden="true" />
            <svg
              className="sc-svg"
              tabIndex={0}
              aria-describedby={id + 'hint'}
              viewBox={'0 0 ' + w + ' ' + h}
              role="img"
              aria-label={
                'Sprint directions, ' + paths.length + (paths.length === 1 ? ' effort' : ' efforts')
              }
              {...handlers}
            >
              <defs>
                {paths.map(({ s, from, end }, i) => (
                  <linearGradient
                    key={s.start}
                    id={id + 'trail' + i}
                    gradientUnits="userSpaceOnUse"
                    x1={from[0]}
                    y1={from[1]}
                    x2={end[0]}
                    y2={end[1]}
                  >
                    <stop stopColor="#6ebcb3" stopOpacity=".22" />
                    <stop offset=".58" stopColor="#148a89" stopOpacity=".65" />
                    <stop offset="1" stopColor="#075b63" />
                  </linearGradient>
                ))}
                <marker id={id + 'tip'} markerWidth="4" markerHeight="4" refX="3.3" refY="2" orient="auto">
                  <path d="M0 0L4 2L0 4Z" fill="var(--sprint-coral)" />
                </marker>
                <clipPath id={id + 'clip'}>
                  <polygon points={corners.map((p) => p.join(',')).join(' ')} />
                </clipPath>
              </defs>
              <g clipPath={'url(#' + id + 'clip)'} fill="none" strokeLinejoin="round" strokeLinecap="round">
                {paths.map(({ s, d, end }, i) => (
                  <g
                    key={s.start}
                    className="sc-run"
                    opacity={active ? (active === s ? 0 : 0.18) : preview ? 0.13 : 0.9}
                    pointerEvents="none"
                  >
                    <path
                      d={d}
                      stroke={'url(#' + id + 'trail' + i + ')'}
                      strokeWidth={paths.length > 35 ? 1.35 : 2.2}
                    />
                    <circle
                      cx={end[0]}
                      cy={end[1]}
                      r="1.9"
                      fill="#075b63"
                      stroke="#f7ffff"
                      strokeWidth=".65"
                    />
                  </g>
                ))}
                {!active &&
                  preview &&
                  paths
                    .filter((p) => p.s.direction === preview)
                    .map(({ s, d }) => (
                      <path
                        key={'preview' + s.start}
                        d={d}
                        pathLength="1"
                        className="sc-trace sc-preview"
                        stroke="var(--sprint-coral)"
                        strokeWidth="2.1"
                        markerEnd={'url(#' + id + 'tip)'}
                        pointerEvents="none"
                      />
                    ))}
                {chosen && (
                  <g key={chosen.s.start} pointerEvents="none">
                    <path d={chosen.d} stroke="var(--sprint-coral)" opacity=".18" strokeWidth="10" />
                    <path
                      d={chosen.d}
                      stroke="var(--sprint-coral)"
                      strokeWidth="3.4"
                      className="sc-trace"
                      pathLength="1"
                      markerEnd={'url(#' + id + 'tip)'}
                    />
                    <circle
                      cx={chosen.from[0]}
                      cy={chosen.from[1]}
                      r="5"
                      stroke="white"
                      fill="var(--sprint-coral)"
                      strokeWidth="2"
                    />
                    <circle
                      cx={chosen.from[0]}
                      cy={chosen.from[1]}
                      r="6"
                      className="sc-halo"
                      stroke="var(--sprint-coral)"
                      strokeWidth="2"
                    />
                  </g>
                )}
                {paths.map(({ d, s }, i) => (
                  <path
                    key={s.start}
                    d={d}
                    stroke="transparent"
                    strokeWidth="8"
                    pointerEvents="stroke"
                    className="sc-hit"
                    data-run={i}
                    onPointerEnter={(e) => {
                      if (!e.buttons && e.pointerType !== 'touch') setHover(i)
                    }}
                    onPointerLeave={() => setHover(null)}
                  />
                ))}
              </g>
              {chosen && (
                <g
                  className="sc-bubble"
                  pointerEvents="none"
                  transform={
                    'translate(' +
                    Math.min(w - 32, Math.max(32, chosen.centre[0] + (chosen.centre[0] > w / 2 ? -46 : 46))) +
                    ' ' +
                    Math.min(h - 15, Math.max(15, chosen.centre[1] - 16)) +
                    ')'
                  }
                >
                  <rect
                    x="-30"
                    y="-12"
                    width="60"
                    height="24"
                    rx="7"
                    fill="#19373d"
                    stroke="var(--sprint-coral)"
                  />
                  <text fill="white" fontWeight="650" fontSize="12" textAnchor="middle" y="4">
                    {chosen.s.distance.toFixed(1)} m
                  </text>
                </g>
              )}
            </svg>
            <canvas ref={front} aria-hidden="true" />
          </div>
        </div>
        <div className="sc-detail">
          <div className="sc-overline">
            {active
              ? 'Sprint ' + number + ' / ' + sprints.length + '  ·  ' + waveTime(active.start)
              : filtered
                ? 'Pinned interval'
                : (direction ?? 'All directions')}
          </div>
          <div className="sc-primary">
            <strong>{active ? active.distance.toFixed(1) + ' m' : paths.length}</strong>
            <span>{active ? active.direction : 'Sprint' + (paths.length === 1 ? '' : 's')}</span>
          </div>
          <div className="sc-pair">
            <div>
              <span>{active ? 'Duration' : 'Average length'}</span>
              <b>
                {active
                  ? (active.end - active.start).toFixed(2) + ' s'
                  : paths.length
                    ? (total / paths.length).toFixed(1) + ' m'
                    : '—'}
              </b>
            </div>
            <div>
              <span>Sprint peak (≈0.5 s)</span>
              <b>{peak ? (active?.peak ?? peak).toFixed(1) + ' km/h' : '—'}</b>
            </div>
          </div>
          {active ? (
            <div className="sc-compare">
              {(
                [
                  ['This sprint', active.distance],
                  ['Average from this area', mean],
                ] as const
              ).map(([label, v]) => (
                <div key={label}>
                  <span>
                    {label}
                    <b>{v ? v.toFixed(1) + ' m' : '—'}</b>
                  </span>
                  <div>
                    <i style={{ width: (100 * v) / Math.max(0.001, mean, active.distance) + '%' }} />
                  </div>
                </div>
              ))}
              <small>
                {cell < 0
                  ? 'Start outside court bounds'
                  : group.length === 1
                    ? 'Only sprint from this area'
                    : Math.abs(difference) < 0.05
                      ? 'At the average for this area'
                      : Math.abs(difference).toFixed(1) +
                        ' m ' +
                        (active.distance > mean ? 'longer' : 'shorter') +
                        ' than average'}
              </small>
              {cell >= 0 && (
                <span>
                  {group.length} {group.length === 1 ? 'start' : 'starts'} in this 2 × 2 m area
                </span>
              )}
            </div>
          ) : (
            <div className="mw-direction" role="group" aria-label="Sprint direction">
              {directions.map((d) => {
                const n = visible.filter((s) => s.direction === d).length
                return (
                  <button
                    type="button"
                    className="ui-btn"
                    data-size="sm"
                    key={d}
                    data-variant={direction === d ? 'primary' : 'ghost'}
                    disabled={!n}
                    aria-label={d + ' ' + n}
                    aria-pressed={direction === d}
                    onPointerEnter={(e) => {
                      if (!direction && n && e.pointerType !== 'touch') setPreview(d)
                    }}
                    onPointerLeave={() => setPreview(null)}
                    onFocus={() => {
                      if (!direction && n) setPreview(d)
                    }}
                    onBlur={() => setPreview(null)}
                    onClick={() => {
                      setDirection(direction === d ? null : d)
                      select(null)
                    }}
                  >
                    <span>{d}</span>
                    <span>
                      <i style={{ width: (100 * n) / (visible.length || 1) + '%' }} />
                    </span>
                    <b>{n}</b>
                  </button>
                )
              })}
            </div>
          )}
          <div className="sc-help">
            {active || direction || filtered ? (
              <button
                className="ui-btn"
                type="button"
                data-size="sm"
                data-variant="ghost"
                onClick={() => {
                  select(null)
                  setDirection(null)
                  if (filtered) clear()
                }}
              >
                Show all sprints
              </button>
            ) : (
              <>
                <span className="sc-key">
                  <i /> Finish
                </span>
                {!!paths.length && (
                  <button
                    type="button"
                    className="ui-btn"
                    data-size="sm"
                    data-variant="ghost"
                    onClick={() => select(longest)}
                  >
                    Longest · {max.toFixed(1)} m
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      {!!paths.length && (
        <div className="sc-browse">
          <span>{index == null ? 'All' : index + 1 + ' / ' + paths.length}</span>
          <div className="sc-ruler" onPointerLeave={() => setHover(null)}>
            <div aria-hidden="true">
              {paths.map(({ s }, i) => (
                <i
                  key={s.start}
                  data-active={index === i}
                  style={{ height: Math.max(9, (100 * s.distance) / (max || 1)) + '%' }}
                />
              ))}
            </div>
            <input
              type="range"
              min="1"
              max={Math.max(1, paths.length)}
              value={(index ?? 0) + 1}
              aria-label="Browse sprints"
              aria-valuetext={
                active ? 'Sprint ' + number + ', ' + active.distance.toFixed(1) + ' metres' : 'All sprints'
              }
              onPointerMove={(e) => {
                if (!e.buttons && e.pointerType !== 'touch') setHover(runAt(e.currentTarget, e.clientX))
              }}
              onChange={(e) => select(Number(e.target.value) - 1)}
              onClick={(e) => {
                if (e.detail) select(runAt(e.currentTarget, e.clientX))
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') select(null)
                if (!active && (e.key === 'Home' || e.key === 'ArrowRight')) {
                  e.preventDefault()
                  select(0)
                }
              }}
            />
          </div>
          <button
            type="button"
            className="ui-btn"
            data-variant="default"
            data-size="sm"
            aria-label="Previous run"
            onClick={() => select(index == null || index === 0 ? paths.length - 1 : index - 1)}
          >
            ←
          </button>
          <button
            type="button"
            className="ui-btn"
            data-variant="default"
            data-size="sm"
            onClick={() => select(index == null ? 0 : (index + 1) % paths.length)}
          >
            Next run →
          </button>
        </div>
      )}
      {clipped > 0 && (
        <div className="sc-boundary">
          {chosen?.clipped ? (
            <span className="sc-warning">
              Clipped at court edge. Distance includes the full tracked path.
            </span>
          ) : (
            <>
              {clipped} {clipped === 1 ? 'path' : 'paths'} clipped at the court edge
            </>
          )}
        </div>
      )}
    </div>
  )
}
