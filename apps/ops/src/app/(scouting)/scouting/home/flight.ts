// Camera coordinates in units of the radius of the seven-point Labs mark.
type Point = [number, number, number]
type XY = [number, number]
const tau = Math.PI * 2
const { sin, cos, min, max, pow, PI } = Math
const clamp = (x: number) => min(1, max(0, x))
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const nodes: Point[] = [
  [0, -1, 0],
  [0.867, -0.5, 0],
  [0.867, 0.5, 0],
  [0, 1, 0],
  [-0.867, 0.5, 0],
  [-0.867, -0.5, 0],
  [0, 0, -0.04],
]
// Same crossings and breaks as shell/LabsMark.
const links = [
  [4, 5],
  [5, 0],
  [0, 1],
  [4, 3],
  [3, 2],
  [0, 6],
  [6, 3],
  [6, 4],
  [6, 2],
  [6, 1],
  [0, 4],
  [0, 2, 0, 0.4],
  [0, 2, 0.6, 1],
  [5, 3, 0, 0.4],
  [5, 3, 0.6, 1],
]
const between = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

function seeded() {
  let n = 1729
  return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296
}

type Ctx = CanvasRenderingContext2D
function dot(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
}
function haze(c: Ctx, x: number, y: number, size: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, size)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  c.fillStyle = g
  c.fillRect(x - size, y - size, size * 2, size * 2)
}
function line(c: Ctx, a: XY, b: XY, color: string, width: number) {
  c.strokeStyle = color
  c.lineWidth = width
  c.beginPath()
  c.moveTo(...a)
  c.lineTo(...b)
  c.stroke()
}

function layout(w: number, h: number) {
  const mobile = w <= 401 && h > w
  const x = w * (mobile ? 0.5 : 0.747)
  const y = mobile ? min(h * 0.27, 240) : h * 0.447
  const r = mobile ? min(0.215 * w, 0.125 * h, 110) : min(0.139 * w, 0.209 * h)
  const horizon = mobile ? y + r * 1.6 : h * 0.772
  return { x, y, r, horizon, mobile }
}

// Paint the distant hemisphere once per resize. Only the nearby stars, connections
// and light travelling along the mark are projected again on each frame.
function sky(c: Ctx, w: number, h: number) {
  const random = seeded()
  const { x, y, r, horizon, mobile } = layout(w, h)
  c.fillStyle = '#030709'
  c.fillRect(0, 0, w, h)
  haze(c, x, y, 3.8 * r, '#11444885')
  haze(c, x + r, y - r, 2.4 * r, '#17425266')
  haze(c, x - r, y + r, 2 * r, '#224c3040')
  for (let i = 0; i < Math.min(4300, (w * h) / 220); i++) {
    const u = random() * w,
      v = random() * h,
      s = pow(random(), 7)
    c.globalAlpha = (0.16 + random() * 0.65) * (mobile || u > 0.47 * w ? 1 : 0.6)
    dot(c, u, v, 0.24 + s * 0.82, '#e1faff')
    if (s > 0.95) haze(c, u, v, 3 + random() * 5, '#7bbaff75')
  }
  c.globalAlpha = 1
  const radius = max(w * 1.49, h * 1.35)
  const center = radius + horizon
  function arc() {
    c.beginPath()
    c.arc(x, center, radius, PI, 2 * PI)
  }
  // Rim light and a band of ionised atmosphere.
  const air = c.createRadialGradient(x, center, radius * 0.98, x, center, radius + 140)
  const rim = (radius * 0.02) / (radius * 0.02 + 140)
  air.addColorStop(0, '#95ffcd')
  air.addColorStop(rim, '#bcffe5')
  air.addColorStop(rim + 0.03, '#57d6ad99')
  air.addColorStop(rim + 0.17, '#217a7370')
  air.addColorStop(1, 'transparent')
  c.fillStyle = air
  c.fillRect(0, horizon - 142, w, h - horizon + 142)
  c.save()
  arc()
  c.clip()
  const ground = c.createRadialGradient(x, center, radius * 0.78, x, center, radius)
  ground.addColorStop(0, '#020507')
  ground.addColorStop(0.8, '#06131a')
  ground.addColorStop(0.965, '#103737')
  ground.addColorStop(1, '#39877a')
  c.fillStyle = ground
  c.fillRect(0, horizon - 1, w, h)
  // Project rings of points on the curved surface, with finer spacing near the horizon.
  const surface = (u: number, t: number): XY => {
    const d = radius * (1 - cos(t))
    return [x + sin(u) * (radius - d), center - cos(u) * (radius - d)]
  }
  for (let i = 0; i < 190; i++) {
    const u = (((random() - 0.6) * w) / radius) * 1.75,
      t = random() * 0.68
    const [cx, cy] = surface(u, t)
    if (cy > h + 50 || cx < -60 || cx > w + 60) continue
    for (let j = 0; j < 90; j++) {
      const [a, b] = surface(u + (random() - 0.5) * random() * 0.07, t + (random() - 0.5) * random() * 0.1)
      c.globalAlpha = random() * 0.65
      dot(c, a, b, 0.24 + random() * 0.55, j % 4 ? '#8df8dc' : '#fff6b8')
    }
  }
  const rings: XY[][] = []
  for (let j = 0; j < 22; j++) {
    const ring: XY[] = []
    for (let i = -54; i <= 28; i++) {
      const p = surface((i + (j % 2) * 0.5 + (random() - 0.5) * 0.8) * 0.015, (j + random() * 0.62) * 0.035)
      const k = ring.length
      if (p[1] < h + 65 && p[0] > -65 && p[0] < w + 65) {
        c.globalAlpha = (0.24 + random() * 0.64) * clamp(1.3 - j / 23)
        if (k) line(c, ring[k - 1], p, '#65d4bc70', 0.63)
        if (j) {
          line(c, rings[j - 1][k], p, '#83ecce70', 0.65)
          if (k) line(c, rings[j - 1][k - 1], p, '#6be4bd54', 0.55)
        }
        dot(c, ...p, random() * 1.25 + 0.3, '#cefbd9')
        if (random() > 0.91) haze(c, ...p, 9, '#b3ff84ca')
      }
      ring.push(p)
    }
    rings.push(ring)
  }
  c.restore()
  arc()
  c.strokeStyle = '#c2ffdf'
  c.lineWidth = 1.2
  c.stroke()
  haze(c, x, horizon, 100, '#d7ff8590')
  haze(c, x, horizon, 28, '#fdffcf')
  c.save()
  c.translate(x, horizon)
  c.scale(1, 0.028)
  haze(c, 0, 0, 220, '#eaffba')
  c.restore()
  if (mobile) {
    const shade = c.createLinearGradient(0, horizon, 0, horizon + Math.min(h * 0.27, 204))
    shade.addColorStop(0, 'transparent')
    shade.addColorStop(0.42, '#030709bb')
    shade.addColorStop(1, '#030709')
    c.fillStyle = shade
    c.fillRect(0, horizon, w, h - horizon)
  } else {
    const mask = c.createLinearGradient(0, 0, w * 0.68, 0)
    mask.addColorStop(0, '#030709c7')
    mask.addColorStop(0.55, '#03070977')
    mask.addColorStop(1, 'transparent')
    c.fillStyle = mask
    c.fillRect(0, 0, w, h)
  }
}

export function startFlight(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')
  const backdrop = document.createElement('canvas')
  const bg = backdrop.getContext('2d', { alpha: false })
  if (!c || !bg) return
  const random = seeded()
  const points: Point[] = []
  // A sparse 3D shell behind and around the brighter, seven-node foreground graph.
  for (let i = 0; i < 285; i++) {
    const a = random() * tau,
      latitude = Math.acos(2 * random() - 1)
    const radius = 1.21 + pow(random(), 2) * 1.25
    points.push([radius * sin(latitude) * cos(a), radius * sin(latitude) * sin(a), radius * cos(latitude)])
  }
  const edges: number[][] = []
  for (let i = 0; i < points.length; i++) {
    const [x, y, z] = points[i]
    for (let j = 0; j < i; j++) {
      const b = points[j]
      const d = (x - b[0]) ** 2 + (y - b[1]) ** 2 + (z - b[2]) ** 2
      if (d < 0.23) edges.push([i, j, 1 - d / 0.23])
    }
  }
  const stars = Array.from({ length: 360 }, () => [random() * tau, 0.2 + random() * 3.8, random()])
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0,
    elapsed = 0,
    last = 0,
    w = 0,
    h = 0,
    scale = 1
  let mx = 0,
    my = 0,
    dx = 0,
    dy = 0

  let entry: { start: number; duration: number } | null = null
  function paint(ctx: Ctx) {
    const { x, y, r, horizon, mobile } = layout(w, h)
    const t = reduce.matches ? 4 : elapsed
    const intro = 1 - pow(1 - clamp(t / 2.35), 3)
    const progress = entry ? clamp((performance.now() - entry.start) / entry.duration) : 0
    const center = smooth(progress / 0.54)
    const drive = smooth((progress - 0.15) / 0.84)
    const drift = (reduce.matches ? 0 : 1) * (1 - center)
    const yaw = 0.56 * (1 - intro) + (0.1 * sin(t * 0.4) + dx * 0.16) * drift
    const tilt = -0.45 * (1 - intro) + (0.076 * cos(t * 0.35) + dy * 0.13) * drift
    // First align the view with the middle node, then accelerate into it.
    const zoom = (r * (0.48 + 0.52 * intro)) / (1 - 0.9 * drive)
    const cx = x + (w / 2 - x) * center + dx * r * 0.065 * drift,
      cy = y + (h / 2 - y) * center + (dy * 0.05 + 0.024 * sin(t * 0.8)) * r * drift
    function project([u, v, z]: Point, angle: number): XY {
      const xx = u * cos(angle) + z * sin(angle),
        depth = z * cos(angle) - u * sin(angle)
      const yy = v * cos(tilt) - depth * sin(tilt)
      const s = (zoom * 5) / (5 - depth * cos(tilt) - v * sin(tilt))
      return [cx + xx * s, cy + yy * s]
    }
    const skyScale = 1 + 0.4 * drive
    ctx.drawImage(backdrop, (-w * (skyScale - 1)) / 2, 0, w * skyScale, h * skyScale)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (const [angle, distance, depth] of stars) {
      const f = (depth + intro * 0.86 + t * 0.013 + drive * 0.86) % 1
      const len = (distance * r) / (1.04 - f)
      const ux = cos(angle),
        uy = sin(angle)
      const a: XY = [cx + ux * len, cy + uy * len]
      if (a[0] < 0 || a[0] > w || a[1] < 0 || a[1] > horizon + 25 + drive * h) continue
      const trail = 1 + len * (0.091 * (1 - intro) + 0.43 * sin(PI * drive))
      ctx.globalAlpha = sin(f * PI) * 0.72
      line(ctx, a, [a[0] + ux * trail, a[1] + uy * trail], '#c3fcfd', 0.45 + depth)
    }
    const field = points.map((p) => project(p, yaw + t * 0.047))
    const fade = field.map(([u, v]) => {
      const distance = Math.hypot(u - cx, v - cy) / zoom
      return (
        clamp((horizon - v) / (r * 0.6)) *
        clamp((distance - 0.56) * 2) *
        clamp(2.7 - distance) *
        (mobile ? 1 : clamp((u - w * 0.45) / (w * 0.16)))
      )
    })
    for (const [i, j, weight] of edges) {
      ctx.globalAlpha = weight * min(fade[i], fade[j]) * 0.42
      line(ctx, field[i], field[j], '#90d9bd', 0.72)
    }
    field.forEach(([u, v], i) => {
      const bright = i % 13 === 0
      ctx.globalAlpha = fade[i] * (0.58 + 0.28 * sin(i + t * 1.2))
      dot(ctx, u, v, bright ? 1.9 : 0.54 + (i % 5) * 0.23, bright ? '#caff75' : '#b0e8e2')
      if (bright) haze(ctx, u, v, 11, '#a5ff73a1')
    })
    const logo = nodes.map((p) => project(p, yaw))
    // Fine threads draw the surrounding cloud into the logo.
    field.forEach((p, i) => {
      if (i % 3) return
      const target = logo[Math.round((Math.atan2(p[1] - cy, p[0] - cx) / tau + 0.25) * 6 + 6) % 6]
      ctx.globalAlpha = fade[i] * 0.14
      line(ctx, p, target, '#abfdc5', 0.66)
    })
    ctx.globalAlpha = 1
    const lit = 0.48 + 0.52 * intro
    for (const [i, j, from = 0, to = 1] of links) {
      const a = between(logo[i], logo[j], from),
        b = between(logo[i], logo[j], to)
      const f = smooth((t - 0.24 - 0.045 * i) / 1.1)
      line(ctx, a, b, '#9bffc75c', 1)
      const end = between(a, b, f)
      line(ctx, a, end, '#9dff5e1c', zoom * 0.065)
      line(ctx, a, end, '#baff8455', zoom * 0.024)
      line(ctx, a, end, '#ccffa9cc', max(1.1, zoom * 0.009))
      const packet = between(a, end, (t * 0.33 + i * 0.15 + j * 0.24) % 1)
      haze(ctx, ...packet, zoom * 0.083, '#caff8db5')
      dot(ctx, ...packet, max(1.1, zoom * 0.01), '#ffffff')
      for (let k = 0; k < 34; k++) {
        const [u, v] = between(a, end, k / 34)
        const drift = zoom * 0.019 * sin(2 * t + k * 0.47 + i) * sin((k * PI) / 34)
        dot(ctx, u + drift, v - drift, 0.64, '#cefca7bb')
      }
    }
    logo.forEach(([u, v], i) => {
      const size = zoom * (i === 6 ? 0.104 : 0.064) * lit
      haze(ctx, u, v, size * 5, '#b6ff496b')
      haze(ctx, u, v, size * 2, '#c8ff6d9c')
      ctx.globalCompositeOperation = 'source-over'
      dot(ctx, u, v, size, i === 6 ? '#f4ffc7' : '#dbffa3')
      dot(ctx, u - size * 0.18, v - size * 0.23, size * 0.53, '#ffffffaa')
      ctx.globalCompositeOperation = 'lighter'
      const phase = (t * 0.44 + i / 7) % 1
      ctx.globalAlpha = (1 - phase) * 0.67
      ctx.strokeStyle = '#bcff7a'
      ctx.lineWidth = 0.85
      ctx.beginPath()
      ctx.arc(u, v, size * (1.3 + phase * 2.7), 0, tau)
      ctx.stroke()
      ctx.globalAlpha = 1
    })
    if (progress > 0.43) {
      // Cut through the canvas at the central node to uncover the actual Home page.
      const open = smooth((progress - 0.43) / 0.55)
      const reach = Math.hypot(w, h) * 0.63 * open
      const [u, v] = logo[6]
      const rim = ctx.createRadialGradient(u, v, 0, u, v, reach)
      rim.addColorStop(0, '#000')
      rim.addColorStop(0.79, '#000')
      rim.addColorStop(1, 'transparent')
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = rim
      ctx.fillRect(0, 0, w, h)
    }
    ctx.restore()
  }
  function tick(now: number) {
    if (!c || document.hidden || reduce.matches) return
    const delta = last ? now - last : 0
    if (entry || !last || delta >= 1000 / 45) {
      elapsed += min(delta, 80) / 1000
      last = now
      dx += (mx - dx) * 0.055
      dy += (my - dy) * 0.055
      paint(c)
    }
    // Settle after the short intro. The CTA can restart the renderer for entry.
    if (entry || elapsed < 4.5) frame = requestAnimationFrame(tick)
  }
  function run() {
    cancelAnimationFrame(frame)
    last = 0
    if (!reduce.matches && !document.hidden) frame = requestAnimationFrame(tick)
    else if (c) paint(c)
  }
  function resize() {
    if (!c || !bg) return
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    scale = min(2, window.devicePixelRatio, Math.sqrt(3600000 / (w * h)))
    canvas.width = backdrop.width = Math.round(w * scale)
    canvas.height = backdrop.height = Math.round(h * scale)
    c.setTransform(scale, 0, 0, scale, 0, 0)
    bg.setTransform(scale, 0, 0, scale, 0, 0)
    sky(bg, w, h)
    paint(c)
  }
  function move(e: PointerEvent) {
    if (entry || reduce.matches || !w || !h) return
    const rect = canvas.getBoundingClientRect()
    mx = clamp((e.clientX - rect.left) / w) * 2 - 1
    my = clamp((e.clientY - rect.top) / h) * 2 - 1
  }
  resize()
  canvas.dataset.ready = 'true'
  run()
  window.addEventListener('resize', resize)
  window.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('visibilitychange', run)
  reduce.addEventListener('change', run)
  return {
    enter(duration: number) {
      if (reduce.matches || document.hidden) return false
      entry = { start: performance.now(), duration }
      run()
      return true
    },
    stop() {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
      document.removeEventListener('visibilitychange', run)
      reduce.removeEventListener('change', run)
      canvas.width = backdrop.width = 1
      delete canvas.dataset.ready
    },
  }
}
