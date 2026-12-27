'use client'
import { useEffect, useMemo, useRef } from 'react'
import {
  courtGrid,
  drawCourt,
  elevations,
  type CourtData,
  type Metric,
} from '@/app/(scouting)/scouting/[id]/report/view/court-density'
import {
  useCourtView,
  CourtZoom,
  courtContext,
  type CameraRef,
} from '@/app/(scouting)/scouting/[id]/report/view/CourtView'
import { mappedTime } from './movementDuration'

const captions: Record<Metric, string> = {
  'Sprint starts': 'Sprints starting in each 2 × 2 m area',
  'Time on court': 'Observed time per square metre',
  Acceleration: 'Peak speed gain per second in each square metre',
  Braking: 'Peak speed loss per second in each square metre',
  'Sprint length': 'Average distance run from each 2 × 2 m area',
}
function format(metric: Metric, v: number) {
  if (metric === 'Time on court') return mappedTime(v)
  if (metric === 'Sprint starts') return String(v)
  return v.toFixed(1) + (metric === 'Sprint length' ? ' m' : ' m/s²')
}
export type SurfaceSelection = { metric?: Metric; onMetric?: (value: Metric) => void }
export default function CourtSurface({
  sprints,
  heat,
  peaks,
  metric: selectedMetric,
  contacts = false,

  sharedCamera,
  probe,
}: CourtData &
  SurfaceSelection & {
    contacts?: boolean
    sharedCamera?: CameraRef
    probe: {
      hover: number | null
      pin: number | null
      setHover: (v: number | null) => void
      setPin: (v: number | null) => void
    }
  }) {
  const localMetric: Metric = sprints.length ? 'Sprint length' : 'Time on court'
  const metric = selectedMetric ?? localMetric
  const caption = contacts ? 'Contacts per m²' : captions[metric]
  const readout = (value: number) => (contacts ? String(value) : format(metric, value))
  const grid = useMemo(() => courtGrid(metric, { sprints, heat, peaks }), [metric, sprints, heat, peaks])
  const target = useMemo(() => elevations(grid), [grid])
  const { hover, pin, setHover, setPin } = probe
  const active = pin ?? hover ?? grid.peak
  const ref = useRef<HTMLCanvasElement>(null)
  const badge = useRef<HTMLDivElement>(null)
  const last = useRef<Float32Array | null>(null)
  const { camera, invalidateRef, controls, handlers } = useCourtView({
    sharedCamera,
    clearHover: () => setHover(null),
    onReset: () => setPin(null),
    onMove: (x, y) => {
      if (pin === null) setHover(hit(x, y))
    },
    onTap: (_, x, y) => {
      const i = hit(x, y)
      setPin(i === pin ? null : i)
    },
  })
  const pts = useRef<[number, number][]>([])
  const cell = grid.cells[active]
  function position(i: number) {
    const pt = pts.current[i],
      el = badge.current
    if (!pt || !el) return
    el.dataset.below = String(pt[1] < 68)
    el.style.left = pt[0] + 'px'
    el.style.top = pt[1] + 'px'
    el.dataset.side = pt[0] > (ref.current?.clientWidth ?? 0) * 0.62 ? 'left' : 'right'
  }
  useEffect(() => {
    position(active)
  }, [active])
  const activeRef = useRef(active)
  useEffect(() => {
    activeRef.current = active
  }, [active])
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const previous = last.current ?? new Float32Array(target.length)
    const start = performance.now()
    const animate = last.current !== target && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    function paint() {
      if (!canvas) return
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h) return
      const ctx = courtContext(canvas, w, h)
      if (!ctx) return
      const t = animate ? Math.min(1, (performance.now() - start) / 460) : 1
      const field = t === 1 ? target : target.map((v, i) => v + (previous[i] - v) * (1 - t) ** 3)
      last.current = field
      pts.current = drawCourt(ctx, w, h, field, camera.current, grid.n)
      position(activeRef.current)
      if (t < 1) frame = requestAnimationFrame(paint)
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    }
    const resize = new ResizeObserver(schedule)
    invalidateRef.current = schedule
    resize.observe(canvas)
    schedule()
    return () => {
      invalidateRef.current = null
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [target, grid.n, camera, invalidateRef])
  function hit(x: number, y: number) {
    const b = ref.current!.getBoundingClientRect()
    let min = 1e6,
      index: number | null = null
    pts.current.forEach(([px, py], i) => {
      const dist = Math.hypot(x - b.left - px, y - b.top - py)
      if (dist < min) {
        min = dist
        index = i
      }
    })
    return min < (Math.min(b.width, b.height) * camera.current.zoom) / grid.n ? index : null
  }
  return (
    <div className="cs-surface">
      <div className="cs-tools">
        <CourtZoom {...controls} />
      </div>
      {grid.peak < 0 ? (
        <div className="cs-empty" role="status">
          No mapped observations for {contacts ? 'contacts' : metric.toLowerCase()} in this selection.
        </div>
      ) : (
        <>
          <div className="cs-stage">
            <canvas
              ref={ref}
              tabIndex={0}
              role="img"
              aria-label={
                (contacts ? 'Shot location' : metric) +
                ' map. ' +
                caption +
                '. Peak ' +
                readout(grid.max) +
                '. Use arrows to rotate or tilt. Shift and arrows to pan.' +
                ' Plus or minus to zoom. Home to reset.'
              }
              {...handlers}
            />
            <div className="cs-probe" ref={badge}>
              <div>
                <strong>{cell?.count ? readout(cell.value) + (contacts ? ' shots' : '') : 'No data'}</strong>
                {metric === 'Sprint length' && cell?.count > 0 && (
                  <small>
                    {cell.count} {cell.count === 1 ? 'sprint' : 'sprints'}
                  </small>
                )}
              </div>
            </div>
          </div>
          <div className="cs-caption">
            <div>
              <span>0</span>
              <i />
              <span>{readout(grid.max)}</span>
            </div>
            <strong>{caption}</strong>
            <span title="Shift + drag to move">Drag to rotate</span>
          </div>
        </>
      )}
    </div>
  )
}
