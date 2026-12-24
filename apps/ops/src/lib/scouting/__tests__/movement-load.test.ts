import { expect, it } from 'vitest'
import { createLoadTrack, matchLoad } from '../movement-load'
import { buildOverview, buildPlayerReport, movementIntervals } from '../movement-report'
import type { AnalysisManifest } from '../use-analysis-result'
import type { TrackRow } from '../movement-series'
import type { MovementPoint } from '../movement-breakdown'

const samples = (positions: number[]): TrackRow[] =>
  positions.map((x, i) => ({
    source_s: i / 10,
    segment_id: 1,
    overlay_visible: true,
    players: { key: { court_m: [x, 14], position_source: 'observed' } },
  }))
const whole = [{ start: 0, end: 2 }]
it('uses the saved path and rolling peak, keeping inferred gap distance separate', () => {
  expect(
    matchLoad({
      observed_distance_m: 2706.153,
      distance_m: 2847.397,
      inferred_distance_m: 141.244,
      max_speed_kmh: 21.075,
    }),
  ).toMatchObject({ distance: 2706.153, peak: 21.075 })
  expect(matchLoad({ distance_m: 41, inferred_distance_m: 11 })).toMatchObject({ distance: 30, peak: null })
  expect(matchLoad({ observed_distance_m: 0, distance_m: 11 })).toMatchObject({ distance: 0 })
  expect(matchLoad(undefined)).toMatchObject({ distance: null, peak: null })
})
it('tracks a change of direction and a burst spanning a file boundary', () => {
  const rows = samples(
    Array.from({ length: 21 }, (_, i) =>
      i <= 5 ? 2 - i * 0.2 : i <= 15 ? 1 + (i - 5) * 0.4 : 5 - (i - 15) * 0.4,
    ),
  )
  const track = createLoadTrack('key')
  track.append(rows.slice(0, 10))
  track.append(rows.slice(10))
  const load = track.select(whole)
  expect(load.distance).toBeCloseTo(7)
  expect(load.peak).toBeCloseTo(14.4)
  expect(track.select(whole)).toBe(load)
  expect(
    track.select([
      { start: 0, end: 0.5 },
      { start: 1.5, end: 2 },
    ]),
  ).toMatchObject({ distance: 3, peak: null })
})
it('never joins different segments, inferred positions or missing observations', () => {
  for (const cause of ['cut', 'inferred', 'gap']) {
    const rows = samples(Array.from({ length: 11 }, (_, i) => (i <= 5 ? 2 : 5)))
    if (cause === 'cut') rows[5].segment_id = 2
    if (cause === 'inferred') rows[5].players.key.position_source = 'inferred'
    if (cause === 'gap') rows.splice(5, 1)
    const track = createLoadTrack('key')
    track.append(rows)
    expect(track.select(whole)).toMatchObject({ distance: 0, peak: null })
  }
})
it('shares full and set figures across the leaderboard and details without relying on fixed-window speed', () => {
  const track = createLoadTrack('key')
  track.append(samples(Array.from({ length: 21 }, (_, i) => i / 10)))
  const player = { key: 'key', id: 'one', name: 'One', team: 0 }
  const m: AnalysisManifest = {
    duration: 2,
    version: 1,
    partial: false,
    coverage: [],
    zoneSchema: {},
    start: 0,
    end: 2,
    broadcastOffset: 0,
    players: [player],
    performance: { key: { observed_distance_m: 20, max_speed_kmh: 15, average_coverage_s: 2 } },
  }
  const points: MovementPoint[] = [
    {
      id: 'one',
      number: 1,
      start: 0,
      end: 1,
      before: { servingTeam: 'a', sets: [{ a: 0, b: 0 }], currentGame: { a: 0, b: 0 } },
    },
  ]
  const source = {
    loads: { key: track },
    data: { key: [{ distance: 4, speed: 14.4, time: 1, duration: 1, segment: 1, heat: { '2,5': 1 } }] },
    motion: { key: [] },
  }
  const intervals = movementIntervals(m, points)
  const overview = buildOverview(m, [player], source, intervals, points)
  const detail = buildPlayerReport(m, points, player, source, intervals)
  for (const value of [overview.all.rows[0], detail.all.summary])
    expect(value).toMatchObject({ distance: 20, peak: 15 })
  for (const value of [overview.sets[0].rows[0], ...detail.intervals.map((g) => g.summary)])
    expect(value).toMatchObject({ distance: 1, peak: 3.6 })
  expect(overview.all.rows[0].serving.heat).toEqual({ '7,14': 1 })
  expect(overview.all.rows[0].returning.total).toBe(0)
  expect(JSON.stringify(overview)).not.toContain('samples')
})
