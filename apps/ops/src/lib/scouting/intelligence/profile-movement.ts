import { effortSummary, type MotionSample } from '../movement-efforts'
import { playerSideHeat, playerSidePoint } from '../court-orientation'
import type { SpeedSample, TrackRow } from '../movement-series'
import type { Movement, Rally } from './profile-analysis'

type Frame = [time: number, segment: number | null, zone: number]
type Interval = SpeedSample & { point?: number; mine?: boolean }
export type TimedRally = Rally & { start: number; end: number }

// Retain only the observed depth band while the match publisher streams tracking chunks.
export function appendFrames(frames: Frame[], rows: TrackRow[], key: string) {
  for (const row of rows) {
    const player = row.players[key],
      xy = player?.court_m
    let zone = -1
    if (
      row.overlay_visible &&
      player?.position_source === 'observed' &&
      xy &&
      xy[0] >= 0 &&
      xy[0] <= 10 &&
      xy[1] >= 0 &&
      xy[1] <= 20
    ) {
      const depth = Math.abs(10 - xy[1])
      zone = depth < 4 ? 0 : depth < 7 ? 1 : 2
    }
    frames.push([row.source_s, row.segment_id, zone])
  }
}

function zoneCounts(rows: Frame[], samples: Interval[]) {
  const entries = [0, 0, 0],
    seconds = [0, 0, 0]
  let cursor = 0,
    previous: Interval | undefined,
    baseline = -1,
    candidate = -1,
    stay = 0
  for (const sample of samples) {
    const start = sample.time - sample.duration
    if (
      !previous ||
      previous.point !== sample.point ||
      previous.segment !== sample.segment ||
      Math.abs(start - previous.time) > 1e-5
    ) {
      baseline = candidate = -1
      stay = 0
    }
    previous = sample
    while (cursor < rows.length && rows[cursor][0] < start - 1e-5) cursor++
    for (; cursor + 1 < rows.length && rows[cursor][0] < sample.time - 1e-5; cursor++) {
      const [time, segment, zone] = rows[cursor]
      const dt = rows[cursor + 1][0] - time
      if (
        segment !== sample.segment ||
        zone < 0 ||
        dt <= 0 ||
        dt > 0.15 ||
        rows[cursor + 1][0] > sample.time + 1e-5
      ) {
        baseline = candidate = -1
        stay = 0
        continue
      }
      seconds[zone] += dt
      if (baseline === -1) baseline = zone
      if (zone !== candidate) {
        candidate = zone
        stay = 0
      }
      stay += dt
      if (zone !== baseline && stay >= 0.5 - 1e-6) {
        entries[zone]++
        baseline = zone
      }
    }
  }
  return { entries, seconds }
}

export function profileMovement(
  rows: Frame[],
  speed: SpeedSample[],
  motion: MotionSample[],
  points: TimedRally[],
  slot: number,
): Movement {
  const heat: Movement['heat'] = {},
    sprints: Movement['sprints'] = [],
    peaks: Movement['peaks'] = {}
  const bucket = () => ({ seconds: [0, 0, 0], entries: [0, 0, 0], points: 0, tracked: 0, matches: 0 })
  const team = { serving: bucket(), returning: bucket() },
    personal = { serving: bucket(), returning: bucket() }
  const accepted: { serving: Interval[]; returning: Interval[] } = { serving: [], returning: [] }
  let i = 0
  for (const p of points) {
    if (p.server < 0) continue
    const role = Math.floor(p.server / 2) === Math.floor(slot / 2) ? 'serving' : 'returning'
    const mine =
      role === 'serving' ? p.server === slot : p.hits.find((h) => h.shot === 'return')?.slot === slot
    team[role].points++
    if (mine) personal[role].points++
    while (i < speed.length && speed[i].time <= p.end + 0.0001) {
      const s = speed[i++]
      if (s.time - s.duration >= p.start - 0.0001) accepted[role].push({ ...s, point: p.n, mine })
    }
  }
  for (const role of ['serving', 'returning'] as const) {
    for (const target of [personal, team]) {
      const samples = accepted[role].filter((s) => target === team || s.mine)
      Object.assign(target[role], zoneCounts(rows, samples), {
        tracked: new Set(samples.map((s) => s.point)).size,
        matches: Number(samples.length > 0),
      })
    }
  }
  for (const s of speed)
    for (const [k, v] of Object.entries(playerSideHeat(s.heat ?? {}))) heat[k] = (heat[k] ?? 0) + v
  const efforts = effortSummary(motion)
  for (const s of efforts.sprints) {
    const [x, y] = playerSidePoint(s.from)
    if (x >= 0 && x <= 10 && y >= 10 && y <= 20) sprints.push({ ...s, from: [x, y] })
  }
  for (const s of efforts.samples) {
    if (s.acceleration == null) continue
    const [x, y] = playerSidePoint([s.x, s.y])
    if (x < 0 || x > 10 || y < 10 || y > 20) continue
    const idx = Math.min(9, Math.floor(y - 10)) * 10 + Math.min(9, Math.floor(x))
    const pair = (peaks[idx] ??= [0, 0])
    pair[0] = Math.max(pair[0], s.acceleration)
    pair[1] = Math.max(pair[1], -s.acceleration)
  }
  return { heat, sprints, peaks, zones: zoneCounts(rows, speed), team, personal }
}
