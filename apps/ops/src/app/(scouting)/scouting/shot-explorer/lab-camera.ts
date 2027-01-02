import { z } from 'zod'
import type { Point } from './catalog'
import { fps, type CameraPath } from './reel-model'

const pair = z.tuple([z.number(), z.number()])
const player = z.object({ court_m: pair.nullish() })
const row = z.object({ source_s: z.number(), overlay_visible: z.boolean(), players: z.record(z.string(), player) })
const sample = z.object({ t: z.number(), image: pair.nullish(), court: pair.nullish() })
export const viewerChunk = z.object({ rows: z.array(row), ball: z.array(sample) })
type Chunk = z.infer<typeof viewerChunk>
export type CameraPoint = Pick<Point, 'start' | 'end'> & { items: Pick<Point['items'][number], 'slot' | 'time'>[] }
type Target = { f: number; x: number }
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

// Viewer time is already in source-video seconds, even for broadcasts with
// a nonzero offset. The export clock is always 30 fps.
export function labCamera(
  point: CameraPoint, chunks: Chunk[], width: number, inverse: number[][], keys: string[],
): CameraPath | null {
  const first = Math.round(point.start * fps), finish = Math.round(point.end * fps)
  const n = finish - first
  if (n <= 0) return null
  const project = ([x, y]: number[]) => {
    const [u, v, w] = inverse.map(([a, b, c]) => a * x + b * y + c)
    return [u / w, v / w]
  }
  const scale = 1920 / width
  const ball = new Map<number, number>()
  const rows = new Map<number, Chunk['rows'][number]>()
  for (const chunk of chunks) {
    for (const r of chunk.rows) {
      if (r.overlay_visible) rows.set(Math.round(r.source_s * fps) - first, r)
    }
    for (const p of chunk.ball) {
      const f = Math.round(p.t * fps) - first
      if (f < 0 || f >= n) continue
      const xy = p.image ?? (p.court && project(p.court))
      if (!xy) throw Error('Missing LabVision coordinates')
      const [x, y] = xy
      if (x >= 0 && x < width && y >= 0 && y * scale < 1080) ball.set(f, x * scale)
    }
  }
  const obs = [...ball].sort(([a], [b]) => a - b).map(([f, x]) => ({ f, x }))
  // Discard isolated reflections. A real track can briefly disappear behind a player.
  const near = (a: Target, b?: Target) => b && Math.abs(a.f - b.f) <= 6 &&
    Math.abs(a.x - b.x) <= 108 * Math.abs(a.f - b.f) + 50
  const flight = obs.filter((p, i) => near(p, obs[i - 1]) || near(p, obs[i + 1]))
  if (flight.length < 2) return null
  const contacts: Target[] = []
  for (const hit of point.items) {
    const f = Math.round(hit.time * fps) - first
    const key = keys[hit.slot]
    if (!key || f < 0 || f > n) continue
    for (let d = 0; d <= 9; d++) {
      const pos = rows.get(f - d)?.players[key]?.court_m ?? rows.get(f + d)?.players[key]?.court_m
      if (!pos) continue
      const x = project(pos)[0] * scale
      if (x >= 0 && x <= 1920) contacts.push({ f, x })
      break
    }
  }
  contacts.sort((a, b) => a.f - b.f)
  function interpolate(list: Target[], i: number, f: number) {
    const a = list[Math.max(0, i - 1)], b = list[Math.min(i, list.length - 1)]
    const t = (f - a.f) / Math.max(1, b.f - a.f)
    return { x: a.x + (b.x - a.x) * t, distance: Math.min(Math.abs(f - a.f), Math.abs(f - b.f)) }
  }
  const guide: number[] = [], low: number[] = [], high: number[] = []
  let gap = 0, missing = 0
  for (let f = 0, i = 0, j = 0; f < n; f++) {
    while (i < flight.length && flight[i].f < f) i++
    while (j < contacts.length && contacts[j].f < f) j++
    const b = interpolate(flight, i, f)
    const player = contacts.length ? interpolate(contacts, j, f) : b
    missing = b.distance === 0 ? 0 : missing + 1
    gap = Math.max(gap, missing)
    // Keep the measured ball close. Bridge gaps towards the next recorded hitter.
    const trust = clamp(1 - b.distance / 10, 0, 1)
    const weight = .22 + .48 * trust
    guide.push(weight * b.x + (.94 - weight) * player.x + .06 * 960)
    const margin = 198 + (1 - trust) * 1920
    low.push(clamp(b.x - margin, 351, 1569))
    high.push(clamp(b.x + margin, 351, 1569))
  }
  let center = guide
  for (let pass = 0; pass < 4; pass++) {
    center = center.map((_, f) => {
      let sum = 0
      for (let k = -7; k <= 7; k++) sum += center[clamp(f + k, 0, n - 1)]
      return clamp(sum / 15, low[f], high[f])
    })
  }
  // Back-propagate fast transitions so a bad detection or a missing stretch
  // cannot cause a jump. Ease into these pans from either direction.
  const forward = center.slice(), backward = center.slice()
  for (let i = 1; i < n; i++) {
    forward[i] = clamp(forward[i], forward[i - 1] - 34, forward[i - 1] + 34)
    const j = n - i - 1
    backward[j] = clamp(backward[j], backward[j + 1] - 34, backward[j + 1] + 34)
  }
  center = forward.map((v, i) => (v + backward[i]) / 2)
  for (let pass = 0; pass < 2; pass++) {
    center = center.map((_, f) => {
      let sum = 0
      for (let k = -3; k <= 3; k++) sum += center[clamp(f + k, 0, n - 1)]
      return sum / 7
    })
  }
  return { first, finish, center: center.map(x => Math.round(x * 10) / 10), gap: gap / fps }
}
