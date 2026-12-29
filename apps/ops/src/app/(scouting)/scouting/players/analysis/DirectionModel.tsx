'use client'
import { useEffect, useRef } from 'react'

export type Vec = [number, number]
export type Projection = (x: number, y: number, z?: number) => Vec
type CourtLayers = { floor: (p: Projection) => void; paths: (p: Projection) => void }
export type Model = { side: number; returning: boolean; shares: number[]; title: string }
export const palette = ['#b5eb59', '#57c8f7', '#ffab52']
const rgb = [
  [181, 235, 89],
  [87, 200, 247],
  [255, 171, 82],
]
const clamp = (t: number, a = 0, b = 1) => Math.min(b, Math.max(a, t))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => t * t * (3 - 2 * t)
const camera = (m: Model) => (m.returning ? 0.42 : m.side * 0.63)
function geometry(m: Model) {
  return [
    m.side * (m.returning ? 3.3 : 2.55),
    m.returning ? 6.35 : 8.45,
    m.returning ? 10 / 3 : 5 / 3,
    ...m.shares.map((_, i) => (m.returning ? ((1 - i) * 10) / 3 : (-m.side * (i + 0.5) * 5) / 3)),
    ...m.shares,
  ]
}
type Frame = {
  yaw: number
  pitch: number
  scale: number
  shape: number[]
  emphasis: number[]
  reveal: number
  rise: number
  arc: number
}

// One coordinate system in metres. Only the direction frequencies are measured.
// The smooth ridges encode those frequencies, not a reconstruction of ball locations.
export function paint(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  f: Frame,
  large: boolean,
  layers?: CourtLayers,
) {
  const co = Math.cos(f.yaw),
    si = Math.sin(f.yaw),
    up = Math.cos(f.pitch),
    depth = Math.sin(f.pitch)
  // Fit the projected glass and base, including perspective at the near corners.
  const projected = (x: number, y: number, z: number): Vec => {
    const d = y * co - x * si,
      perspective = 1 / (1 - (d * up + z * depth) / 98)
    return [(x * co + y * si) * perspective, (d * depth - z * up) * perspective]
  }
  const corners = [
    [-5, -10],
    [5, -10],
    [5, 10],
    [-5, 10],
  ] as Vec[]
  const bounds = corners.flatMap(([x, y]) => [projected(x, y, 3), projected(x, y, -0.52)])
  const xs = bounds.map((p) => p[0]),
    ys = bounds.map((p) => p[1])
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys)
  const scale =
    Math.min(
      (w * 0.902) / Math.max(14.5, right - left),
      (h * (large ? 0.822 : 0.887)) / Math.max(12, bottom - top),
    ) * f.scale
  const project = (x: number, y: number, z = 0): Vec => {
    const [u, v] = projected(x, y, z)
    return [w * 0.5 + (u - (left + right) * 0.5) * scale, h * 0.5 + (v - (top + bottom) * 0.5) * scale]
  }
  c.clearRect(0, 0, w, h)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  function path(pts: Vec[], closed = false) {
    c.beginPath()
    c.moveTo(...pts[0])
    for (let i = 1; i < pts.length; i++) c.lineTo(...pts[i])
    if (closed) c.closePath()
  }
  function poly(pts: Vec[], fill: string | CanvasGradient, stroke?: string, width = 1) {
    path(pts, true)
    c.fillStyle = fill
    c.fill()
    if (stroke) {
      c.lineWidth = width
      c.strokeStyle = stroke
      c.stroke()
    }
  }
  function line(a: Vec, b: Vec, color: string, width = 1) {
    path([a, b])
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  const at = (z: number) => corners.map(([x, y]) => project(x, y, z))
  const floor = at(0),
    base = at(-0.52)
  c.save()
  c.shadowBlur = large ? 23 : 13
  c.shadowOffsetY = large ? 12 : 6
  c.shadowColor = 'rgba(6,43,41,.37)'
  poly(base, '#103b39')
  c.restore()
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    poly([floor[i], floor[j], base[j], base[i]], i % 2 ? '#0c3535' : '#19554f', '#113f3b', 0.65)
  }
  const surface = c.createLinearGradient(0, h * 0.15, 0, h * 0.92)
  surface.addColorStop(0, '#2c8178')
  surface.addColorStop(0.52, '#1c675f')
  surface.addColorStop(1, '#114c48')
  poly(floor, surface, '#d7f7e9', 1.25)
  for (let i = -9; i <= 9; i++) line(project(-5, i), project(5, i), '#ffffff10', 0.6)
  for (let i = -4; i <= 4; i++) line(project(i, -10), project(i, 10), '#ffffff10', 0.6)
  for (const y of [-6.95, 6.95]) line(project(-5, y), project(5, y), '#e7fff3dc', large ? 1.6 : 1.05)
  line(project(0, -7.3), project(0, 7.3), '#e7fff3dc', large ? 1.6 : 1.05)
  const glass = (front: boolean) => {
    for (let i = 0; i < 4; i++) {
      const [x, y] = corners[i],
        [xx, yy] = corners[(i + 1) % 4]
      if ((y + yy) * co - (x + xx) * si > 0 !== front) continue
      const end = i % 2 === 0,
        parts = end ? 5 : 10
      const pt = (t: number, z: number) => project(mix(x, xx, t), mix(y, yy, t), z)
      for (let k = 0; k < parts; k++) {
        const a = k / parts,
          b = (k + 1) / parts
        const pane = end || k < 2 || k >= parts - 2
        if (!pane) continue
        const tall = end ? 3 : 2.4
        poly([pt(a, 0), pt(b, 0), pt(b, tall), pt(a, tall)], front ? '#bbfaff10' : '#89c7cf30')
        line(pt(a, 0), pt(a, tall), front ? '#b8e3e566' : '#578d9180', 0.7)
        line(pt(a, tall), pt(b, tall), front ? '#a6d7dc88' : '#578d91ad', 0.85)
        if (k === parts - 1 || k === 1) line(pt(b, 0), pt(b, tall), '#64969985', 0.75)
      }
    }
  }
  glass(false)
  const [sx, sy, bw, ...rest] = f.shape
  const wideCourt = clamp((bw - 5 / 3) / (5 / 3))
  const stopY = -4.6 - 0.6 * wideCourt
  const net = () => {
    poly([project(-5, 0), project(5, 0), project(5, 0, 0.92), project(-5, 0, 0.92)], '#092e32a6')
    for (let i = 0; i <= 48; i++)
      line(project((i * 10) / 48 - 5, 0), project((i * 10) / 48 - 5, 0, 0.92), '#c4e7df66', 0.45)
    for (let i = 1; i <= 3; i++) line(project(-5, 0, i * 0.22), project(5, 0, i * 0.22), '#c4e7df66', 0.45)
    for (const x of [-5, 5]) line(project(x, 0), project(x, 0, 1.05), '#082e2e', large ? 3 : 2)
    line(project(-5, 0, 0.92), project(5, 0, 0.92), '#f4fcf7', large ? 2.2 : 1.4)
  }
  if (layers) {
    if (co < 0) net()
    layers.floor(project)
    if (co >= 0) net()
    glass(true)
    layers.paths(project)
    return
  }
  if (co < 0) net()
  // Unobserved directions have no trajectory or density to draw.
  const order = [0, 1, 2].filter((i) => rest[3 + i] > 0).sort((a, b) => (rest[b] - rest[a]) * si)
  for (const i of order) {
    const x = rest[i],
      l = x - bw * 0.5,
      r = x + bw * 0.5
    const color = palette[i],
      a = f.emphasis[i]
    c.globalAlpha = a
    const back = -6.93 - 2.95 * wideCourt
    poly(
      [project(l, back), project(r, back), project(r, -0.12), project(l, -0.12)],
      color + '3b',
      color + 'cb',
      0.8,
    )
    const height = rest[3 + i] * 7.6 * f.rise
    const nx = large ? 14 : 8,
      ny = large ? 22 : 14
    const peak = (j: number, k: number) => {
      const u = j / nx,
        v = k / ny
      const t = Math.sin(Math.PI * u) ** 1.35 * Math.sin(Math.PI * v) ** 1.85
      return { p: project(mix(l, r, u), mix(back, -0.22, v), height * t), t }
    }
    const grid = Array.from({ length: ny + 1 }, (_, k) =>
      Array.from({ length: nx + 1 }, (_, j) => peak(j, k)),
    )
    for (let v = 0; v < ny; v++)
      for (let u = 0; u < nx; u++) {
        const j = si > 0 ? nx - 1 - u : u,
          k = co > 0 ? v : ny - 1 - v
        const cell = [grid[k][j], grid[k][j + 1], grid[k + 1][j + 1], grid[k + 1][j]]
        const t = cell.reduce((n, p) => n + p.t, 0) / 4
        const shade = 0.34 + 0.65 * Math.sqrt(t)
        const tone =
          'rgb(' + rgb[i].map((n, d) => Math.round(n * shade + [12, 43, 43][d] * (1 - shade))).join(',') + ')'
        const pts = cell.map((p) => p.p)
        poly(pts, tone, tone, 0.8)
        path(pts, true)
        c.strokeStyle = 'rgba(255,255,255,.25)'
        c.lineWidth = large ? 0.55 : 0.4
        c.stroke()
      }
    c.globalAlpha = 1
  }
  if (co >= 0) net()
  glass(true)
  for (const i of [...order].sort((a, b) => f.emphasis[a] - f.emphasis[b])) {
    const x = rest[i],
      color = palette[i],
      a = f.emphasis[i]
    const endY = stopY + 2.35
    const progress = ease(clamp((f.reveal - i * 0.075) / 0.85))
    if (progress < 0.01) continue
    const point = (t: number, shadow = false): Vec =>
      project(
        mix(sx, x, t),
        mix(sy, endY, t),
        shadow ? 0.02 : mix(0.82, 0.48, t) + 4 * t * (1 - t) * (1.55 + i * 0.28 + f.arc),
      )
    const pts = Array.from({ length: 32 }, (_, k) => point((k * progress) / 31))
    c.globalAlpha = a
    line(point(0, true), point(progress, true), '#10353570', 1)
    path(pts)
    c.strokeStyle = '#082b32a0'
    c.lineWidth = large ? 4 : 2.6
    c.stroke()
    path(pts)
    c.strokeStyle = color
    c.lineWidth = large ? 2.25 : 1.5
    c.stroke()
    const tip = point(progress),
      last = point(progress - 0.025)
    c.save()
    c.translate(...tip)
    c.rotate(Math.atan2(tip[1] - last[1], tip[0] - last[0]))
    const size = large ? 9 : 5.5
    poly(
      [
        [size * 0.42, 0],
        [-size, size * 0.52],
        [-size * 0.68, 0],
        [-size, -size * 0.52],
      ],
      color,
    )
    c.restore()
    c.globalAlpha = 1
  }
  // An open ring marks the starting side only.
  const source = project(sx, sy, 0.07)
  c.beginPath()
  c.ellipse(...source, scale * 0.48, scale * 0.48 * depth, 0, 0, Math.PI * 2)
  c.strokeStyle = '#ffffff'
  c.lineWidth = large ? 2 : 1.3
  c.stroke()
  line(source, project(sx, sy, 0.82), '#ffffff', 1.3)
}

type Props = { model: Model; active: number; large: boolean; hover?: boolean; reset?: number }
export default function DirectionModel({ model, active, large, hover = false, reset = 0 }: Props) {
  const initial = useRef({ model, active, hover, reset })
  const el = useRef<HTMLCanvasElement>(null)
  const update = useRef<((m: Model, a: number, h: boolean, r: number) => void) | null>(null)
  useEffect(() => {
    const canvas = el.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const { model, active, hover, reset } = initial.current
    let current = model,
      idx = active,
      lastReset = reset,
      frame = 0,
      live = true,
      hovered = hover
    let yaw = camera(model),
      pitch = large ? 0.55 : 0.6,
      zoom = 1
    let state: Frame = {
      yaw: yaw - 0.62,
      pitch: 1.02,
      scale: 0.76,
      shape: geometry(model),
      rise: 0,
      reveal: 0,
      arc: 0,
      emphasis: [1, 1, 1],
    }
    let drag: { x: number; y: number; yaw: number; pitch: number } | null = null
    const draw = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h || !live) return
      const d = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
        canvas.width = Math.round(w * d)
        canvas.height = Math.round(h * d)
      }
      ctx.setTransform(d, 0, 0, d, 0, 0)
      paint(ctx, w, h, state, large)
    }
    const animate = (duration: number, switching: boolean, over = false) => {
      cancelAnimationFrame(frame)
      const from = state,
        goal = geometry(current),
        start = performance.now()
      const aim = yaw + (over ? 0.16 : 0) + (idx >= 0 ? (idx - 1) * 0.095 : 0)
      const delta = Math.atan2(Math.sin(aim - from.yaw), Math.cos(aim - from.yaw))
      const step = (now: number) => {
        if (!live) return
        const t = reduced.matches ? 1 : clamp((now - start) / duration)
        const move = ease(t),
          lift = Math.sin(t * Math.PI)
        const blend = 1 - (1 - t) ** 3
        state = {
          yaw: from.yaw + delta * move + (switching ? 0.35 * lift : 0),
          pitch: mix(from.pitch, pitch - (over ? 0.06 : 0), move) + (switching ? 0.28 * lift : 0),
          scale: mix(from.scale, zoom * (over ? 1.052 : 1), blend) - (switching ? 0.14 * lift : 0),
          shape: goal.map((v, i) => mix(from.shape[i], v, move)),
          rise: clamp(mix(from.rise, 1, blend) - (switching ? 0.68 * lift : 0)),
          arc: lift * 0.6,
          reveal: switching ? clamp((t - 0.23) / 0.77) : mix(from.reveal, 1, move),
          emphasis: from.emphasis.map((v, i) => mix(v, idx === -1 || idx === i ? 1 : 0.15, blend)),
        }
        draw()
        if (t < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }
    update.current = (next, a, over, r) => {
      const changed = next.title !== current.title,
        restore = r !== lastReset
      if (!changed && !restore && idx === a && over === hovered) return
      current = next
      idx = a
      lastReset = r
      hovered = over
      if (changed || restore) {
        yaw = camera(next)
        pitch = large ? 0.55 : 0.6
        zoom = 1
      }
      animate(changed ? 900 : restore ? 550 : 330, changed, over)
    }
    const down = (e: PointerEvent) => {
      if (!large || e.button !== 0) return
      drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch }
      canvas.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      cancelAnimationFrame(frame)
      yaw = drag.yaw + (e.clientX - drag.x) * 0.012
      pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.005, 0.27, 1.29)
      state = {
        ...state,
        yaw,
        pitch,
        scale: zoom,
        shape: geometry(current),
        rise: 1,
        reveal: 1,
        arc: 0,
        emphasis: [0, 1, 2].map((i) => (idx < 0 || idx === i ? 1 : 0.15)),
      }
      draw()
    }
    const up = () => {
      drag = null
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Home') {
        yaw = camera(current)
        pitch = 0.55
        zoom = 1
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') yaw += e.key === 'ArrowLeft' ? -0.21 : 0.21
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        pitch = clamp(pitch + (e.key === 'ArrowUp' ? 0.09 : -0.09), 0.27, 1.29)
      else if (e.key === '+' || e.key === '-' || e.key === '=')
        zoom = clamp(zoom + (e.key === '-' ? -0.12 : 0.12), 0.7, 1.6)
      else return
      e.preventDefault()
      animate(240, false)
    }
    const resize = new ResizeObserver(draw)
    resize.observe(canvas)
    if (large) {
      canvas.addEventListener('pointerdown', down)
      canvas.addEventListener('pointermove', move)
      canvas.addEventListener('lostpointercapture', up)
      canvas.addEventListener('keydown', key)
    }
    animate(large ? 830 : 1060, false)
    return () => {
      live = false
      cancelAnimationFrame(frame)
      resize.disconnect()
      update.current = null
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('lostpointercapture', up)
      canvas.removeEventListener('keydown', key)
    }
  }, [large])
  useEffect(() => {
    update.current?.(model, active, hover, reset)
  }, [model, active, hover, reset])
  return (
    <canvas
      ref={el}
      role={large ? 'img' : undefined}
      tabIndex={large ? 0 : undefined}
      aria-hidden={!large}
      aria-label={
        large
          ? model.title + ' in 3D. Drag or use arrows to rotate. Plus and minus zoom. Home resets the view.'
          : undefined
      }
    />
  )
}
