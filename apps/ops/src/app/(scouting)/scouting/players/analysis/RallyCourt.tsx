'use client'
import { useEffect, useRef, useState } from 'react'
import { paint, type Projection, type Vec } from './DirectionModel'
import css from './rally.module.css'

export type Cell = { n: number; lost: number; color: string; name: string }
export type Sequence = { serve: string; direction: string; flight: string; cell: number }
type Props = {
  cells: Cell[]
  side: number
  selected: number
  example: Sequence | null
  onPick: (index: number) => void
  replay: number
}
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const depths = [0, 4, 7, 10]
type XYZ = [number, number, number]

function layers(
  c: CanvasRenderingContext2D,
  props: Props,
  progress: number,
  yaw: number,
  hover: number,
  polygons: Vec[][],
) {
  const { cells, selected, example, side } = props
  const raised = (i: number) => 0.04 + (i === selected ? 0.18 : 0)
  function path(pts: Vec[], color: string, width: number, fill?: string) {
    c.beginPath()
    pts.forEach(([x, y], j) => (j ? c.lineTo(x, y) : c.moveTo(x, y)))
    if (fill) {
      c.closePath()
      c.fillStyle = fill
      c.fill()
    }
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  const floor = (p: Projection) => {
    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 3),
        x = ((i % 3) * 10) / 3 - 5
      const l = x + 0.04,
        r = x + 10 / 3 - 0.04,
        y = depths[row] + 0.045,
        b = depths[row + 1] - 0.045,
        z = raised(i)
      const corners = [p(l, y, z), p(r, y, z), p(r, b, z), p(l, b, z)]
      polygons[i] = corners
      const cell = cells[i]
      const hot = i === selected || i === hover
      const color = cell.n < 15 ? (cell.n ? '#aabeb8' : '#638c83') : cell.color
      c.globalAlpha = hot ? 1 : cell.n ? 0.92 : 0.46
      path(corners, hot ? '#fff' : '#18493f', hot ? 2.65 : 1, color)
      c.globalAlpha = 1
      if (cell.n < 15 && cell.n > 0) {
        c.save()
        c.clip()
        for (let u = -3; u < 4; u += 0.38) path([p(l + u, y, z), p(l + u + 4, b, z)], '#ffffff38', 1)
        c.restore()
      }
    }
    if (example) {
      const x = -side * (example.serve === 't' ? 0.7 : example.serve === 'wide' ? 4.15 : 2.55)
      path(
        [p(x - 0.62, -6.9), p(x + 0.62, -6.9), p(x + 0.62, -0.08), p(x - 0.62, -0.08)],
        '#c0f85690',
        1,
        '#c0f85622',
      )
    }
  }
  function paths(p: Projection) {
    function circle(pt: Vec, r: number, fill: string, border: string) {
      c.beginPath()
      c.arc(...pt, r, 0, Math.PI * 2)
      c.fillStyle = fill
      c.fill()
      c.lineWidth = 1.6
      c.strokeStyle = border
      c.stroke()
    }
    const centers = cells.map((_, i) =>
      p(
        (((i % 3) - 1) * 10) / 3,
        (depths[Math.floor(i / 3)] + depths[Math.floor(i / 3) + 1]) / 2,
        raised(i) + 0.08,
      ),
    )
    const width = Math.hypot(p(3.3, 4)[0] - p(0, 4)[0], p(3.3, 4)[1] - p(0, 4)[1])
    const font = clamp(width * 0.235, 10, 15)
    const flight: Vec[] = []
    function numbers() {
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      centers.forEach(([x, y], i) => {
        const cell = cells[i]
        if (!cell.n || width < 38 || Math.abs(Math.cos(yaw)) < 0.2) return
        const tag = i === selected || i === hover
        if (cell.n < 15 && !tag) return
        const text = Math.round((cell.lost / cell.n) * 100) + '%'
        c.font = '650 ' + font + 'px system-ui'
        const w = c.measureText(text).width + 11
        // Find space inside the zone without covering a ball or arrow.
        // Use the entire route so the text stays put during replay.
        if (flight.length) {
          let best = -Infinity
          const row = Math.floor(i / 3),
            col = i % 3
          for (const dx of [0, -0.7, 0.7])
            for (const dy of [0, -0.77, 0.77]) {
              const [a, b] = p(
                ((col - 1) * 10) / 3 + dx,
                (depths[row] + depths[row + 1]) / 2 + dy,
                raised(i) + 0.08,
              )
              const margin = Math.min(
                1.45,
                ...flight.map(([u, v]) =>
                  Math.max(Math.abs(a - u) / (w / 2 + 3), Math.abs(b - v) / (font * 0.65 + 4)),
                ),
              )
              const score = margin - 0.17 * (Math.abs(dx) + Math.abs(dy))
              if (score > best) {
                best = score
                x = a
                y = b
              }
            }
        }
        if (tag) {
          c.beginPath()
          c.roundRect(x - w / 2, y - font * 0.78, w, font * 1.56, 6)
          c.fillStyle = '#153733'
          c.fill()
        }
        c.fillStyle = tag ? 'white' : '#1a3831'
        c.fillText(text, x, y + 0.5)
      })
    }
    if (!example) {
      numbers()
      return
    }
    const sx = side * 2.22,
      bx = -side * (example.serve === 't' ? 0.7 : example.serve === 'wide' ? 4.15 : 2.55)
    const start: XYZ = [sx, 8.98, 0.86],
      bounce: XYZ = [bx, -5.58, 0]
    const receiver: XYZ = [bx * 1.04, -7.76, 0.86]
    const row = Math.floor(example.cell / 3)
    // A return can be intercepted before reaching its intended lane.
    // Keep the illustrated third contact inside the measured zone.
    const lane = example.direction === 'middle' ? 0 : example.direction === 'parallel' ? -side : side
    const center = (((example.cell % 3) - 1) * 10) / 3
    const end: XYZ = [clamp(lane * 3.35, center - 1.1, center + 1.1), depths[row] + 0.86, 1.05]
    const serve = '#c7ff53',
      reply = '#50ddff'
    const t = clamp(progress / 0.45),
      u = clamp((progress - 0.48) / 0.52)
    function arc(from: XYZ, to: XYZ, rise: number) {
      return (s: number): Vec =>
        p(mix(from[0], to[0], s), mix(from[1], to[1], s), mix(from[2], to[2], s) + 4 * rise * s * (1 - s))
    }
    const before = arc(start, bounce, 1.22),
      after = arc(bounce, receiver, 0.16)
    const out = (s: number) => (s <= 0.83 ? before(s / 0.83) : after((s - 0.83) / 0.17))
    const back = arc(receiver, end, example.flight === 'lob' ? 4.3 : 1.04)
    for (let i = 0; i <= 48; i++) flight.push(out(i / 48), back(i / 48))
    function draw(fn: (s: number) => Vec, t: number, color: string, arrow: number) {
      if (t <= 0) return
      const line = Array.from({ length: 65 }, (_, i) => fn((i * t) / 64))
      path(line, '#072e35bb', 5.3)
      path(line, color, 2.9)
      if (t >= arrow) {
        const a = fn(arrow - 0.015),
          b = fn(arrow)
        c.save()
        c.translate(...b)
        c.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]))
        path(
          [
            [7, 0],
            [-6, -5],
            [-4, 0],
            [-6, 5],
          ],
          '#123330',
          1,
          color,
        )
        c.restore()
      }
      if (t < 1) circle(fn(t), 5, color, 'white')
    }
    draw(out, t, serve, 0.53)
    if (t >= 0.83) circle(p(...bounce), 3.7, serve, '#1b443d')
    draw(back, u, reply, 0.68)
    circle(p(...start), 5, serve, '#183730')
    if (t === 1) circle(p(...receiver), 5, reply, '#173b35')
    if (u === 1) {
      path([p(...end), p(end[0], end[1], raised(example.cell))], '#18373090', 1.2)
      circle(p(...end), 5.2, reply, '#153730')
    }
    numbers()
  }
  return { floor, paths }
}

export default function RallyCourt(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [reset, setReset] = useState(0)
  const last = useRef({ yaw: -0.98, pitch: 1.05, side: 0, reset: 0, scale: 0.84 })
  const options = useRef(props)
  const { side, replay, selected, example, cells } = props
  const stamp = JSON.stringify([side, selected, example, cells, replay, reset])
  useEffect(() => {
    options.current = props
  })
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    const cam = last.current,
      prev = { ...cam }
    const orient = side !== prev.side || prev.reset !== reset

    const polygons: Vec[][] = []
    let hovered = -1,
      anim = 0,
      progress = 0,
      manual = false
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const draw = () => {
      const w = el.clientWidth,
        h = el.clientHeight,
        d = Math.min(2, devicePixelRatio || 1)
      if (!w || !h) return
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) {
        el.width = Math.round(w * d)
        el.height = Math.round(h * d)
      }
      ctx.setTransform(d, 0, 0, d, 0, 0)
      paint(
        ctx,
        w,
        h,
        { ...cam, shape: [], emphasis: [], rise: 1, reveal: 1, arc: 0 },
        true,
        layers(ctx, options.current, progress, cam.yaw, hovered, polygons),
      )
    }
    const begin = performance.now()
    const frame = (now: number) => {
      const elapsed = reduced ? 5000 : now - begin
      const t = clamp(elapsed / 740),
        ease = t * t * (3 - 2 * t)
      if (orient && !manual) {
        cam.side = side
        cam.reset = reset
        cam.yaw =
          prev.yaw + Math.atan2(Math.sin(side * 0.84 - prev.yaw), Math.cos(side * 0.84 - prev.yaw)) * ease
        cam.pitch = mix(prev.pitch, 0.69, ease) + 0.16 * Math.sin(Math.PI * t)
        cam.scale = mix(prev.scale, 1.065, ease)
      }
      progress = clamp((elapsed - (orient ? 330 : 0)) / 1490)
      draw()
      if (progress < 1) anim = requestAnimationFrame(frame)
    }
    function hit(e: PointerEvent) {
      const box = el!.getBoundingClientRect(),
        x = e.clientX - box.left,
        y = e.clientY - box.top
      return polygons.findIndex((shape, i) => {
        if (!options.current.cells[i].n) return false
        let inside = false
        for (let j = 0, k = shape.length - 1; j < shape.length; k = j++) {
          const [a, b] = shape[j],
            [d, f] = shape[k]
          if (b > y !== f > y && x < ((d - a) * (y - b)) / (f - b) + a) inside = !inside
        }
        return inside
      })
    }
    let drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      el.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, moved: false }
    }
    const move = (e: PointerEvent) => {
      if (!drag) {
        const idx = hit(e)
        if (hovered !== idx) {
          hovered = idx
          el.style.cursor = idx >= 0 ? 'pointer' : 'grab'
          draw()
        }
        return
      }
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < 4) return
      manual = true
      drag.moved = true
      hovered = -1
      cam.yaw = drag.yaw + dx * 0.009
      cam.pitch = clamp(drag.pitch + dy * 0.005, 0.42, 1.29)
      draw()
    }
    const up = (e: PointerEvent) => {
      if (drag && !drag.moved) {
        const i = hit(e)
        if (i >= 0) options.current.onPick(i)
      }
      drag = null
    }
    const leave = () => {
      hovered = -1
      el.style.cursor = 'grab'
      draw()
    }
    const cancel = () => {
      drag = null
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Home') setReset((n) => n + 1)
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        cam.yaw += e.key === 'ArrowLeft' ? -0.18 : 0.18
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        cam.pitch = clamp(cam.pitch + (e.key === 'ArrowUp' ? 0.09 : -0.09), 0.42, 1.29)
      else return
      manual = true
      e.preventDefault()
      draw()
    }
    const observer = new ResizeObserver(draw)
    observer.observe(el)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('lostpointercapture', cancel)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('keydown', key)
    anim = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(anim)
      observer.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('lostpointercapture', cancel)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('keydown', key)
    }
  }, [stamp, side, reset])
  return (
    <div className={css.scene}>
      <canvas
        tabIndex={0}
        role="img"
        aria-label="3D third-shot loss rates. Drag or use arrows to rotate. Select a zone to inspect its returns."
        ref={canvas}
      />
      <div className={css.controls}>
        <button type="button" onClick={() => setReset((r) => r + 1)}>
          ↺ Reset view
        </button>
      </div>
      <div className={css.guide}>Drag to rotate · Select a zone</div>
    </div>
  )
}
