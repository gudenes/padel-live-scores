// Analysis uses small frames. Positions, speeds and crop constraints use the
// editor's 1920 × 1080 reference space and 30 fps clock.
import { fps, type CameraPath } from './reel-model'

export const width = 768, height = 432
const scale = 1920 / width
export type Candidate = { x: number; y: number; score: number }
type Node = Candidate & { frame: number; total: number; prev?: Node; dx: number; dy: number }

// Look for a small moving highlight with a yellow/green bias. Compare the
// same pixel on both sides of the frame to suppress lines, logos and ads.
export function candidates(a: Uint8ClampedArray, b: Uint8ClampedArray, c: Uint8ClampedArray) {
  const found: Candidate[] = []
  const stride = 4 * width
  for (let y = 5; y < height * .9; y++) {
    const inset = Math.round(Math.max(8, 131 - Math.abs(y - 156) * .55))
    const left = y < 72 ? Math.max(inset, 232) : inset
    for (let x = left, i = y * stride + x * 4; x < width - inset; x++, i += 4) {
      const green = b[i + 1]
      if (green < 90 || green < b[i] - 25) continue
      const change = green - Math.max(a[i + 1], c[i + 1])
      if (change < 17) continue
      const yellow = (green + b[i]) / 2 - b[i + 2]
      if (yellow < -42 || (change < 42 && yellow < -10)) continue
      const around = (b[i - 19] + b[i + 21] + b[i + 1 - 5 * stride] + b[i + 1 + 5 * stride]) / 4
      if (green < around + 14) continue
      // A moving patch larger than a ball is more likely a player or racket.
      let patch = 0
      for (const j of [-20, 20, -5 * stride, 5 * stride]) {
        if (b[i + j + 1] > green - 35 && b[i + j + 1] - Math.max(a[i + j + 1], c[i + j + 1]) > 17) patch++
      }
      const score = Math.min(1.7, change / 65) + Math.min(1.8, yellow / 52) +
        Math.min(1, (green - around) / 85) - .8 * patch
      if (score < .78) continue
      const px = (x + .5) * scale, py = (y + .5) * scale
      let min = 0, index = -1
      for (let k = 0; k < found.length; k++) {
        const p = found[k]
        if (Math.abs(px - p.x) < 14 && Math.abs(py - p.y) < 14) { index = k; break }
        if (p.score < found[min].score) min = k
      }
      if (index < 0 && found.length >= 14) index = min
      if (index < 0) found.push({ x: px, y: py, score })
      else if (score > found[index].score) found[index] = { x: px, y: py, score }
    }
  }
  return found
}

// Find a continuous flight through competing observations. Penalise long
// gaps and changes of velocity, but allow a reversal on impact.
function flight(frames: Candidate[][]) {
  const history: Node[][] = []
  let best: Node | undefined
  for (const [frame, peaks] of frames.entries()) {
    const row: Node[] = []
    for (const p of peaks) {
      const node: Node = { ...p, frame, total: 0, dx: 0, dy: 0 }
      for (let dt = 1; dt <= Math.min(frame, fps); dt++) {
        for (const prev of history[frame - dt]) {
          const base = prev.total - .33 * (dt - 1)
          if (base + .75 <= node.total) continue
          const dx = (p.x - prev.x) / dt, dy = (p.y - prev.y) / dt
          const speed = Math.hypot(dx, dy)
          if (speed > 98) continue
          let total = base - .58 * Math.max(0, 6 - speed) - .04 * Math.max(0, speed - 54)
          if (prev.prev) {
            const error = Math.hypot(dx - prev.dx, dy - prev.dy - .65 * dt)
            total -= Math.min(6, Math.max(0, error - 3 - .12 * speed) * .24 / Math.sqrt(dt))
            if (speed > 5 && error < 4 + .08 * speed) total += .75
          }
          if (total > node.total) Object.assign(node, { prev, dx, dy, total })
        }
      }
      node.total += p.score - .6
      if (!best || node.total > best.total) best = node
      row.push(node)
    }
    history.push(row)
  }
  const path: Node[] = []
  for (let p = best; p; p = p.prev) path.push(p)
  return path.reverse()
}

export function planCamera(frames: Candidate[][], first: number, finish: number): CameraPath | null {
  const path = flight(frames)
  const points: Node[] = []
  for (let i = 0, j = 0; i < path.length; i = j) {
    j = i + 1
    while (j < path.length && path[j].frame - path[j - 1].frame <= 5) j++
    if (j - i >= 4) points.push(...path.slice(i, j))
  }
  const n = frames.length
  if (points.length < Math.max(8, n * .42)) return null
  // Reject flickering stationary highlights, even if they are very bright.
  if (!points.some(p => Math.hypot(p.x - points[0].x, p.y - points[0].y) > 30)) return null
  let gap = Math.max(points[0].frame, n - 1 - points[points.length - 1].frame)
  const guide = Array<number>(n).fill(points[0].x)
  for (let j = 1; j < points.length; j++) {
    const a = points[j - 1], b = points[j]
    const dt = b.frame - a.frame
    if (dt > 16 && Math.abs(b.x - a.x) > 370) return null
    gap = Math.max(gap, dt - 1)
    for (let k = 1; k <= dt; k++) guide[a.frame + k] = a.x + (b.x - a.x) * k / dt
  }
  if (gap > fps) return null
  const last = points[points.length - 1]
  guide.fill(last.x, last.frame)
  // Look ahead through the entire cut, so a change of direction is eased
  // into before the impact. Keep the ball inside the 702px portrait window.
  let center = guide.map(x => x * .87 + 960 * .13)
  for (let pass = 0; pass < 4; pass++) {
    center = center.map((_, i) => {
      let sum = 0
      for (let k = -7; k <= 7; k++) sum += center[Math.max(0, Math.min(n - 1, i + k))]
      return Math.max(351, Math.min(1569, Math.max(guide[i] - 265, Math.min(guide[i] + 265, sum / 15))))
    })
  }
  if (center.some((x, i) => !Number.isFinite(x) || Math.abs(x - guide[i]) > 318 ||
      (i > 0 && Math.abs(x - center[i - 1]) > 48))) return null
  return { first, finish, center, gap: gap / fps }
}
