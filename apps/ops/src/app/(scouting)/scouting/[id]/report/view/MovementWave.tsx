'use client'
import { memo, useId, useState } from 'react'
import type { Sprint } from '@/lib/scouting/movement-efforts'
import './movement-wave.css'

export type Lane = { label: string; values: (number | null)[] }
type Event = { time: number; number: number; converted: boolean; role: 'saving' | 'winning' }
type Props = {
  lanes: Lane[]
  start: number
  end: number
  step: number
  sprints?: Sprint[]
  events?: Event[]
  tracked?: number[]
  acceleration?: boolean
  selected?: number | null
  onSelect?: (index: number | null) => void
}
const palette = ['#c7f756', '#ff9381']
const width = 1000
const pct = (x: number) => 100 * x + '%'
export function waveTime(n: number) {
  const seconds = Math.max(0, Math.floor(n + 1e-8))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

// A sample is anchored at the centre of its observed interval, including a partial final interval.
// End each ribbon at a gap. The horizontal tangents keep the curve within the two measured values.
export function ribbonPaths(values: Lane['values'], fraction: number, ceiling: number) {
  const pieces: { ridge: string; face: string; left: number; right: number }[] = []
  let path = '',
    left = 0,
    prevX = 0,
    prevY = 0
  const x = (i: number) => Math.min(1, i * fraction) * width
  values.forEach((v, i) => {
    if (v === null) return
    const centre = (x(i) + x(i + 1)) / 2,
      y = 100 - (100 * v) / ceiling
    if (!path) {
      left = x(i)
      path = 'M' + left + ' ' + y + 'H' + centre
    } else {
      const mid = (prevX + centre) / 2
      path += 'C' + mid + ' ' + prevY + ' ' + mid + ' ' + y + ' ' + centre + ' ' + y
    }
    prevX = centre
    prevY = y
    if (values[i + 1] == null) {
      path += 'H' + x(i + 1)
      pieces.push({ ridge: path, face: path + 'V100H' + left + 'Z', left, right: x(i + 1) })
      path = ''
    }
  })
  return pieces
}

const Surface = memo(function Surface({
  values,
  ceiling,
  fraction,
  depth,
  color,
}: {
  values: Lane['values']
  ceiling: number
  fraction: number
  depth: boolean
  color: string
}) {
  const id = 'ridge' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const paths = ribbonPaths(values, fraction, ceiling)
  const ridge = paths.map((p) => p.ridge).join(' ')
  const face = paths.map((p) => p.face).join(' ')
  return (
    <svg viewBox="0 -22 1024 126" preserveAspectRatio="none" aria-hidden="true" className="mw-surface">
      <defs>
        <clipPath id={id + 'bounds'}>
          {paths.map((p) => (
            <rect key={p.left} x={p.left} y="-22" width={p.right - p.left} height="126" />
          ))}
        </clipPath>
        <path id={id} d={ridge} fill="none" vectorEffect="non-scaling-stroke" />
        <linearGradient id={id + 'fill'} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={color} stopOpacity=".65" />
          <stop offset="1" stopColor={color} stopOpacity=".055" />
        </linearGradient>
      </defs>
      {depth && (
        <g clipPath={'url(#' + id + 'bounds)'} stroke={color} strokeLinejoin="round">
          {Array.from({ length: 6 }, (_, i) => (
            <use
              key={i}
              href={'#' + id}
              transform={'translate(' + (6 - i) * 1.3 + ' ' + (i - 6) * 2.1 + ')'}
              strokeOpacity={0.1 + i * 0.045}
              strokeWidth=".85"
            />
          ))}
        </g>
      )}
      <path d={face} fill="#17261f" />
      <path d={face} fill={'url(#' + id + 'fill)'} />
      {depth && (
        <g stroke={color} strokeWidth=".65" opacity=".24">
          {[0.2, 0.4, 0.6, 0.8].map((f) => (
            <use
              key={f}
              href={'#' + id}
              transform={'translate(0 ' + (100 - 100 * f) + ') scale(1 ' + f + ')'}
            />
          ))}
        </g>
      )}
      <use href={'#' + id} stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  )
})

export default function MovementWave({
  lanes,
  start,
  end,
  step,
  tracked,
  acceleration = false,
  sprints,
  events,
  selected,
  onSelect,
}: Props) {
  const [depth, setDepth] = useState(true)
  const [hover, setHover] = useState<number | null>(null)
  const [local, setLocal] = useState<number | null>(null)
  const pin = onSelect ? (selected ?? null) : local
  const setPin = onSelect ?? setLocal
  const count = lanes[0]?.values.length ?? 0
  const span = end - start
  const observed = lanes.some((l) => l.values.some((v) => v !== null))
  if (!count || span <= 0 || (!observed && !sprints?.length))
    return (
      <p role="status">
        {acceleration
          ? 'No observed acceleration for this interval.'
          : 'No interval has five seconds of tracked movement.'}
      </p>
    )
  const fraction = step / span
  const ceiling = acceleration
    ? 12
    : Math.max(60, Math.ceil(Math.max(...lanes.flatMap((l) => l.values.map((v) => v ?? 0))) / 20) * 20)
  const unit = acceleration ? 'm/s²' : 'm/min'
  const index = Math.min(count - 1, pin ?? hover ?? 0)
  const inspecting = hover !== null || pin !== null
  const left = Math.min(1, index * fraction),
    right = Math.min(1, (index + 1) * fraction)
  const from = start + index * step,
    to = Math.min(end, start + (index + 1) * step)
  const timeLabel =
    acceleration && step < 1
      ? from.toFixed(2) + '–' + to.toFixed(2) + ' s'
      : waveTime(from) + '–' + waveTime(to)
  const interval = (t: number) => Math.min(count - 1, Math.floor((t - start) / step))
  const read = (l: Lane) => (l.values[index] == null ? 'No data' : l.values[index].toFixed(1) + ' ' + unit)
  const current = sprints?.filter((s) => interval(s.start) === index) ?? []
  const matchEvents = events?.filter((e) => e.time >= start && e.time <= end) ?? []
  const eventLabel = (e: Event) =>
    'Point ' +
    e.number +
    ' · ' +
    (e.role === 'saving' ? 'Serving' : 'Returning') +
    ' · ' +
    (e.converted ? 'Break converted' : 'Break saved')
  const label = lanes.map((l) => l.label + ' ' + read(l)).join(', ')
  const tickIndex = (el: HTMLElement, x: number) => {
    const rect = el.getBoundingClientRect()
    return Math.max(0, Math.min(count - 1, Math.floor((x - rect.left) / rect.width / fraction)))
  }
  return (
    <div className="mw-wrap">
      {!observed && <p>No measurements in this interval. Sprint starts are shown on the time axis.</p>}
      <div className="mw-controls">
        <span>{inspecting ? timeLabel : 'Drag to explore · Tap to pin'}</span>
        {!!sprints?.length && (
          <button
            className="ui-btn"
            type="button"
            data-size="sm"
            data-variant="ghost"
            onClick={() => {
              const next = sprints.find((s) => interval(s.start) > (pin ?? -1)) ?? sprints[0]
              setHover(null)
              setPin(interval(next.start))
            }}
          >
            Next sprint →
          </button>
        )}
        {pin !== null && (
          <button
            className="ui-btn"
            type="button"
            data-size="sm"
            data-variant="ghost"
            onClick={() => {
              setPin(null)
              setHover(null)
            }}
          >
            Clear interval
          </button>
        )}
        <div role="group" aria-label="Chart depth" className="mc-switch">
          {['3D wave', 'Flat'].map((l, i) => (
            <button
              type="button"
              className="ui-btn"
              data-size="sm"
              key={l}
              aria-pressed={depth === (i === 0)}
              data-variant={depth === (i === 0) ? 'primary' : 'ghost'}
              onClick={() => setDepth(!i)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="mw-stage">
        <div
          role="slider"
          aria-label={acceleration ? 'Acceleration and braking timeline' : 'Movement intensity timeline'}
          aria-valuemin={0}
          aria-valuemax={count - 1}
          aria-valuenow={index}
          aria-valuetext={
            timeLabel +
            ', ' +
            label +
            (sprints
              ? ', ' + current.length + (current.length === 1 ? ' sprint start' : ' sprint starts')
              : '')
          }
          tabIndex={0}
          className="mw-plot"
          onPointerMove={(e) => {
            const i = tickIndex(e.currentTarget, e.clientX)
            if (e.buttons === 1 && e.currentTarget.hasPointerCapture(e.pointerId)) setPin(i)
            else if (pin === null && e.pointerType !== 'touch') setHover(i)
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setHover(null)
            setPin(tickIndex(e.currentTarget, e.clientX))
          }}
          onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            const next: Record<string, number | null> = {
              ArrowLeft: Math.max(0, index - 1),
              ArrowDown: Math.max(0, index - 1),
              ArrowRight: Math.min(count - 1, index + 1),
              ArrowUp: Math.min(count - 1, index + 1),
              Home: 0,
              End: count - 1,
              Escape: null,
              Enter: index,
              ' ': index,
            }
            if (Object.hasOwn(next, e.key)) {
              e.preventDefault()
              setHover(null)
              setPin(next[e.key])
            }
          }}
        >
          {lanes.map((l, i) => {
            const value = l.values[index]
            return (
              <div
                className="mw-lane"
                key={l.label + i}
                style={{ color: palette[i], '--mw-color': palette[i] } as React.CSSProperties}
              >
                <div className="mw-lane-head">
                  <strong>{l.label}</strong>
                  <b>
                    {inspecting
                      ? read(l)
                      : 'Peak ' +
                        (l.values.some((n) => n != null)
                          ? Math.max(...l.values.map((n) => n ?? 0)).toFixed(1) + ' ' + unit
                          : '—')}
                  </b>
                </div>
                <div className="mw-grid">
                  <span>{ceiling}</span>
                  <span>{ceiling / 2}</span>
                  <span>0</span>
                  <Surface
                    values={l.values}
                    ceiling={ceiling}
                    fraction={fraction}
                    depth={depth}
                    color={palette[i]}
                  />
                  {inspecting && (
                    <div className="mw-cursor" style={{ left: pct((left + right) / 2) }}>
                      {value != null && <i style={{ bottom: pct(value / ceiling) }} />}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          {(!!sprints?.length || matchEvents.length > 0) && (
            <div className="mw-marks">
              {sprints?.map((s, i) => (
                <i
                  key={i}
                  data-active={inspecting && interval(s.start) === index}
                  style={{ left: pct((s.start - start) / span) }}
                />
              ))}
              {matchEvents.map((e) => (
                <b
                  key={e.number}
                  style={{
                    left: pct((e.time - start) / span),
                    color: e.role === 'saving' ? '#ff9381' : '#c7f756',
                    background: e.converted ? 'currentColor' : '#15231e',
                  }}
                  title={eventLabel(e)}
                />
              ))}
            </div>
          )}
          <div className="mw-axis">
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <span key={f} style={{ left: pct(f) }}>
                {span < 5 ? (start + f * span).toFixed(1) + 's' : waveTime(start + f * span)}
              </span>
            ))}
          </div>
        </div>
        {(sprints || tracked) && (
          <div className="mw-readout">
            <span>{inspecting ? timeLabel : 'Entire interval'}</span>
            {tracked && inspecting && <span>{tracked[index]?.toFixed(1)} s tracked</span>}
            {sprints && (
              <span>
                {inspecting ? current.length : sprints.length} sprint{' '}
                {(inspecting ? current.length : sprints.length) === 1 ? 'start' : 'starts'}
              </span>
            )}
            {inspecting && current.length > 0 && (
              <span>
                {current.length === 1
                  ? current[0].direction + ' · ' + current[0].distance.toFixed(1) + ' m · '
                  : 'Fastest sprint '}
                {Math.max(...current.map((s) => s.peak)).toFixed(1)} km/h
              </span>
            )}
            {inspecting &&
              matchEvents
                .filter((e) => interval(e.time) === index)
                .map((e) => <span key={e.number}>{eventLabel(e)}</span>)}
          </div>
        )}
      </div>
    </div>
  )
}
