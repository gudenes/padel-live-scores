import { playerSideHeat, playerSidePoint } from '@/lib/scouting/court-orientation'
import type { Sprint } from '@/lib/scouting/movement-efforts'

export const metrics = ['Sprint starts', 'Time on court', 'Acceleration', 'Braking', 'Sprint length'] as const
export type Metric = (typeof metrics)[number]
export type CourtData = {
  sprints: Sprint[]
  heat: Record<string, number>
  peaks?: Record<number, [number, number]>
}
export type Cell = { value: number; count: number }
export type Grid = ReturnType<typeof courtGrid>

// Sprint starts use 2 m squares for a local average with a meaningful sample count.
// Heat and acceleration are already published in 1 m cells.
export function startCell(s: Sprint) {
  const [x, y] = playerSidePoint(s.from)
  if (x < 0 || x > 10 || y < 10 || y > 20) return -1
  return Math.min(4, Math.floor((y - 10) / 2)) * 5 + Math.min(4, Math.floor(x / 2))
}
export function courtGrid(metric: Metric, { sprints, heat, peaks }: CourtData) {
  const n = metric === 'Sprint starts' || metric === 'Sprint length' ? 5 : 10
  const cells: Cell[] = Array.from({ length: n * n }, () => ({ value: 0, count: 0 }))
  if (metric === 'Time on court') {
    for (const [key, value] of Object.entries(playerSideHeat(heat))) {
      const [x, y] = key.split(',').map(Number)
      const cell = cells[(y - 10) * 10 + x]
      if (cell && value > 0) {
        cell.value = value
        cell.count = 1
      }
    }
  } else if (metric === 'Acceleration' || metric === 'Braking') {
    for (const [key, pair] of Object.entries(peaks ?? {})) {
      const cell = cells[Number(key)]
      if (cell) {
        cell.value = pair[metric === 'Acceleration' ? 0 : 1]
        cell.count = 1
      }
    }
  } else {
    for (const s of sprints) {
      const cell = cells[startCell(s)]
      if (!cell) continue
      cell.count++
      cell.value += metric === 'Sprint length' ? s.distance : 1
    }
    if (metric === 'Sprint length') for (const c of cells) if (c.count) c.value /= c.count
  }
  const peak = cells.reduce(
    (best, c, i) => (c.count && (!cells[best]?.count || c.value > cells[best].value) ? i : best),
    -1,
  )
  return { n, cells, peak, max: cells[peak]?.value ?? 0, metric }
}
export const resolution = 60
export function elevations({ cells, max, n }: Grid) {
  const size = resolution + 1
  const heights = new Float32Array(size * size)
  if (!max) return heights
  // Ease between cell centres with no overshoot. Each labelled centre reaches
  // its measured height. The outside half-cells fall away to the court edge.
  const ease = (t: number) => t * t * (3 - 2 * t)
  const sample = (x: number, y: number) =>
    x < 0 || x >= n || y < 0 || y >= n ? 0 : cells[y * n + x].value / max
  function coordinate(i: number) {
    const t = (i / resolution) * n
    if (t < 0.5) return 2 * t - 1
    if (t > n - 0.5) return 2 * t - n
    return t - 0.5
  }
  for (let j = 0; j < size; j++) {
    const y = coordinate(j),
      b = Math.floor(y),
      fy = ease(y - b)
    for (let i = 0; i < size; i++) {
      const x = coordinate(i),
        a = Math.floor(x),
        fx = ease(x - a)
      const upper = sample(a, b) * (1 - fx) + sample(a + 1, b) * fx
      const lower = sample(a, b + 1) * (1 - fx) + sample(a + 1, b + 1) * fx
      heights[j * size + i] = upper * (1 - fy) + lower * fy
    }
  }
  return heights
}
type Vec = [number, number]
type Project = (x: number, y: number, h?: number) => Vec
const colors = [
  [225, 241, 249],
  [114, 208, 223],
  [65, 193, 181],
  [146, 216, 130],
  [255, 222, 102],
  [255, 152, 69],
  [246, 82, 52],
]
function tint(t: number) {
  const q = t * (colors.length - 1),
    k = Math.min(colors.length - 2, Math.floor(q))
  return 'rgb(' + colors[k].map((c, i) => Math.round(c + (colors[k + 1][i] - c) * (q - k))).join(',') + ')'
}
const ramp = Array.from({ length: 256 }, (_, i) => tint(i / 255))

export const defaultCamera = { angle: 0.52, pitch: 0.55, x: 0, y: 0, zoom: 1 }
export type Camera = typeof defaultCamera

// Coordinates use a unit half-court, with the net at v = 0.
export function courtProjection(w: number, h: number, camera: Camera) {
  const { angle, zoom, x: offsetX, y: offsetY, pitch } = camera
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  const scale = zoom * Math.min((w - 48) / 1.44, (h - 48) / 1.04)
  const project: Project = (u, v, z = 0) => [
    w * (0.5 + offsetX) + ((u - 0.5) * cos + (v - 0.5) * sin) * scale,
    h * (0.565 + offsetY) +
      ((v - 0.5) * cos - (u - 0.5) * sin) * scale * pitch -
      z * scale * 0.31 * Math.sqrt(1 - pitch * pitch),
  ]
  return { project, cos, sin }
}

// Ground overlays live between the floor and the near side of the net.
export function drawCourt(
  base: CanvasRenderingContext2D,
  w: number,
  h: number,
  heights: Float32Array | null,
  camera: Camera,
  n: number,
  foreground: CanvasRenderingContext2D = base,
) {
  const { project, cos, sin } = courtProjection(w, h, camera)
  let ctx = base
  ctx.clearRect(0, 0, w, h)
  if (foreground !== base) foreground.clearRect(0, 0, w, h)
  const path = (pts: Vec[], closed = false) => {
    ctx.beginPath()
    ctx.moveTo(...pts[0])
    for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i])
    if (closed) ctx.closePath()
  }
  const line = (a: Vec, b: Vec, color: string, weight = 1) => {
    path([a, b])
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.stroke()
  }
  ctx.save()
  path([project(0, 0), project(1, 0), project(1, 1), project(0, 1)], true)
  ctx.shadowColor = 'rgba(23,51,59,.30)'
  ctx.shadowBlur = 22
  ctx.shadowOffsetY = 14
  ctx.fillStyle = '#b9daea'
  ctx.fill()
  ctx.restore()
  function net() {
    const a = project(0, 0),
      b = project(1, 0),
      at = project(0, 0, 0.3),
      bt = project(1, 0, 0.3)
    path([a, b, bt, at], true)
    ctx.fillStyle = '#17393955'
    ctx.fill()
    for (let i = 0; i <= 80; i++) line(project(i / 80, 0), project(i / 80, 0, 0.3), '#10333399', 0.65)
    for (let i = 0; i <= 6; i++) line(project(0, 0, i * 0.05), project(1, 0, i * 0.05), '#143b4099', 0.7)
    line(at, bt, '#143137', 2.4)
    line(a, at, '#143137', 4)
    line(b, bt, '#143137', 4)
  }
  if (cos >= 0) net()
  const m = resolution,
    stride = m + 1
  if (!heights) {
    // Same zero-height mesh as density, drawn in strips for fast dragging.
    path([project(0, 0), project(1, 0), project(1, 1), project(0, 1)], true)
    ctx.fillStyle = ramp[0]
    ctx.fill()
    for (let i = 0; i <= m; i++) {
      line(project(i / m, 0), project(i / m, 1), 'rgba(255,255,255,.25)', 0.55)
      line(project(0, i / m), project(1, i / m), 'rgba(255,255,255,.25)', 0.55)
    }
    line(project(0, 0.7), project(1, 0.7), '#fffd', 1.6)
    line(project(0.5, 0), project(0.5, 0.7), '#fffd', 1.6)
  } else {
    const pts: Vec[] = []
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= m; i++) pts.push(project(i / m, j / m, heights[j * stride + i]))
    const ids: number[] = []
    for (let r = 0; r < m; r++)
      for (let c = 0; c < m; c++) ids.push((cos >= 0 ? r : m - 1 - r) * stride + (sin > 0 ? m - 1 - c : c))
    ctx.lineJoin = 'round'
    for (const k of ids) {
      const b = k + stride
      const value = (heights[k] + heights[k + 1] + heights[b] + heights[b + 1]) / 4
      path([pts[k], pts[k + 1], pts[b + 1], pts[b]], true)
      ctx.fillStyle = ramp[Math.max(0, Math.min(255, Math.round(value * 255)))]
      ctx.strokeStyle = ctx.fillStyle
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,.25)'
      ctx.lineWidth = 0.55
      ctx.stroke()
    }
    const service = Math.round(0.7 * m) * stride
    ctx.strokeStyle = '#fffd'
    ctx.lineWidth = 1.6
    path(pts.slice(service, service + stride))
    ctx.stroke()
    path(Array.from({ length: Math.round(0.7 * m) + 1 }, (_, i) => pts[i * stride + m / 2]))
    ctx.stroke()
  }
  ctx = foreground
  if (cos < 0) net()
  ctx.font = '600 10px system-ui'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [edge, label] of [
    [0, 'NET'],
    [1, 'BACK GLASS'],
  ] as const) {
    const [x, y] = project(0.5, edge, edge === 0 ? 0.3 : 0)
    const width = ctx.measureText(label).width + 14
    const cy = Math.min(h - 11, Math.max(11, y + (edge === 0 ? -14 : 15) * (cos >= 0 ? 1 : -1)))
    ctx.fillStyle = '#163632'
    ctx.beginPath()
    ctx.roundRect(x - width / 2, cy - 9, width, 18, 4)
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.fillText(label, x, cy)
  }
  if (!heights) return []
  return Array.from({ length: n * n }, (_, i) => {
    const x = ((i % n) + 0.5) / n,
      y = (Math.floor(i / n) + 0.5) / n
    return project(x, y, heights[Math.round(y * m) * stride + Math.round(x * m)])
  })
}
