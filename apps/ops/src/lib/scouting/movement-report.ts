import {
  breakMovement,
  movementGroups,
  summarizeMovement,
  type MovementGroup,
  type MovementPoint,
} from './movement-breakdown'
import { effortSummary, type MotionSample } from './movement-efforts'
import { intensityBins, speedBands, type SpeedSample } from './movement-series'
import { matchLoad, missingLoad, type LoadTracks } from './movement-load'
import { playerSideHeat, playerSidePoint } from './court-orientation'
import { linkedTrack } from './tracking-roster'
import type { AnalysisManifest } from './use-analysis-result'
import type { MovementData } from './movement-cache'

type Roster = { id: string; name: string }[]
type Source = MovementData & { loads?: LoadTracks }
type Windows = MovementGroup['windows']

function court(samples: SpeedSample[], zones: number[]) {
  const heat = playerSideHeat(movementHeat(samples))
  const total = Object.values(heat).reduce((a, b) => a + b, 0)
  return { heat, total, zones }
}

export function roleWindows(m: AnalysisManifest, points: MovementPoint[], group?: MovementGroup) {
  const side = (team: 'a' | 'b') => {
    const selected = points.filter(
      (p) => p.before.servingTeam === team && (!group || group.id === 's' + p.before.sets.length),
    )
    return movementGroups(
      selected,
      'set',
      m.start,
      m.end,
      m.broadcastOffset,
      m.scoutingAlignment,
    ).groups.flatMap((g) => g.windows)
  }
  return { a: side('a'), b: side('b') }
}
export function overviewScope(
  m: AnalysisManifest,
  players: Roster,
  source: Source,
  group?: MovementGroup,
  points: MovementPoint[] = [],
) {
  const start = group?.windows[0]?.start ?? m.start,
    end = group?.windows.at(-1)?.end ?? m.end
  const roles = roleWindows(m, points, group)
  const teams: SpeedSample[][] = [[], []]
  const rows = players.flatMap((p, i) => {
    const identity = linkedTrack(p, i, m.players)
    if (!identity) return []
    const key = identity.key,
      speed = source.data[key] ?? [],
      track = source.loads?.[key]
    const { samples, zones } = summarizeMovement(speed, group?.windows)
    teams[Math.floor(i / 2)].push(...samples)
    const main = group ? (track?.select(group.windows) ?? missingLoad) : matchLoad(m.performance[key])
    const sprints = effortSummary(source.motion[key] ?? [], group?.windows).sprints.length
    const byRole = (windows: Windows) => {
      const selected = summarizeMovement(speed, windows)
      return { ...(track?.select(windows) ?? missingLoad), ...court(selected.samples, selected.zones) }
    }
    return [
      {
        i,
        ...main,
        sprints,
        ...court(samples, zones),
        serving: byRole(i < 2 ? roles.a : roles.b),
        returning: byRole(i < 2 ? roles.b : roles.a),
      },
    ]
  })
  const series = teams.map((samples) =>
    intensityBins(samples, start, end).map(({ time, value }) => ({ time, value })),
  )
  const seconds = rows.reduce((sum, row) => sum + row.seconds, 0)
  const distance = rows.some((row) => row.distance != null)
    ? rows.reduce((sum, row) => sum + (row.distance ?? 0), 0)
    : null
  const fastest = rows.filter((row) => row.peak != null).sort((a, b) => b.peak! - a.peak!)[0]?.i ?? null
  const sprints = rows.reduce((sum, row) => sum + row.sprints, 0)
  const intensity = distance !== null && seconds > 0 ? (distance / seconds) * 60 : null
  return { start, end, series, rows, distance, fastest, sprints, intensity }
}

export type MovementScope = ReturnType<typeof overviewScope>

export function effortChart(motion: MotionSample[], windows?: MovementGroup['windows']) {
  const { samples, ...efforts } = effortSummary(motion, windows, true)
  const first = samples[0]?.time ?? 0,
    last = samples.at(-1)?.time ?? 1,
    span = Math.max(1, last - first)
  // Preserve both extrema in each of the 420 chart columns.
  const bins = new Map<number, { min: number; max: number; time: number }>()
  // Save observed peak magnitudes by 1 m square, rotated to the player's own end.
  // Never infer a location from a temporal bin or a missing observation.
  const peaks: Record<number, [number, number]> = {}
  for (const s of samples) {
    if (s.acceleration === null) continue
    const [x, y] = playerSidePoint([s.x, s.y])
    if (x >= 0 && x <= 10 && y >= 10 && y <= 20) {
      const cell = Math.min(9, Math.floor(y - 10)) * 10 + Math.min(9, Math.floor(x))
      const pair = (peaks[cell] ??= [0, 0])
      pair[0] = Math.max(pair[0], s.acceleration)
      pair[1] = Math.max(pair[1], -s.acceleration)
    }
    const key = Math.floor(((s.time - first) / span) * 420),
      b = bins.get(key)
    if (b) {
      b.min = Math.min(b.min, s.acceleration)
      b.max = Math.max(b.max, s.acceleration)
    } else bins.set(key, { min: s.acceleration, max: s.acceleration, time: s.time })
  }
  return { ...efforts, peaks, count: samples.length, first, last, bins: Array.from(bins.values()) }
}

export function movementHeat(samples: SpeedSample[]) {
  const raw: Record<string, number> = {}
  for (const sample of samples)
    for (const [key, value] of Object.entries(sample.heat ?? {})) raw[key] = (raw[key] ?? 0) + value
  return raw
}

function detailScope(
  m: AnalysisManifest,
  points: MovementPoint[],
  speed: SpeedSample[],
  motion: MotionSample[],
  team: 'a' | 'b',
  key: string,
  loads: LoadTracks | undefined,
  group?: MovementGroup,
) {
  const start = group?.windows[0]?.start ?? m.start,
    end = group?.windows.at(-1)?.end ?? m.end
  const { samples, zones, seconds: sampleSeconds } = summarizeMovement(speed, group?.windows)
  const load = group ? (loads?.[key]?.select(group.windows) ?? missingLoad) : matchLoad(m.performance[key])
  const summary = { ...load, zones, sampleSeconds }
  const { events, comparisons } = breakMovement(
    points,
    speed,
    start,
    end,
    m.broadcastOffset,
    m.scoutingAlignment,
    team,
  )
  return {
    summary,
    heat: movementHeat(samples),
    bands: speedBands(samples),
    bins: intensityBins(samples, start, end),
    efforts: effortChart(motion, group?.windows),
    breaks: {
      events,
      comparisons: comparisons.map(
        ({ role, label, successes, points, trackedPoints, intensity, seconds, average }) => ({
          role,
          label,
          successes,
          points,
          trackedPoints,
          intensity,
          seconds,
          average,
        }),
      ),
    },
  }
}

export function movementIntervals(m: AnalysisManifest, points: MovementPoint[]) {
  return (['set', 'game', 'point'] as const).flatMap((level) =>
    movementGroups(points, level, m.start, m.end, m.broadcastOffset, m.scoutingAlignment).groups.map(
      (group) => ({ level, group }),
    ),
  )
}
export function buildOverview(
  m: AnalysisManifest,
  players: Roster,
  source: Source,
  intervals: ReturnType<typeof movementIntervals>,
  points: MovementPoint[],
) {
  const sets = intervals.filter((item) => item.level === 'set')
  return {
    all: overviewScope(m, players, source, undefined, points),
    sets: sets.map(({ group }) => ({ id: group.id, ...overviewScope(m, players, source, group, points) })),
  }
}

export function buildPlayerReport(
  m: AnalysisManifest,
  points: MovementPoint[],
  track: AnalysisManifest['players'][number],
  source: Source,
  intervals: ReturnType<typeof movementIntervals>,
) {
  const detail = (group?: MovementGroup) =>
    detailScope(
      m,
      points,
      source.data[track.key],
      source.motion[track.key],
      track.team === 0 ? 'a' : 'b',
      track.key,
      source.loads,
      group,
    )
  return {
    all: detail(),
    intervals: intervals.map(({ level, group }) => ({ level, id: group.id, ...detail(group) })),
  }
}
export type MovementOverview = ReturnType<typeof buildOverview>
export type MovementPlayerReport = ReturnType<typeof buildPlayerReport>
