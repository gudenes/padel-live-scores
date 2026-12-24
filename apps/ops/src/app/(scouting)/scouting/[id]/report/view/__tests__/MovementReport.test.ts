// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { it, expect, vi, afterEach } from 'vitest'
import { createLoadTrack } from '@/lib/scouting/movement-load'
import { buildOverview, buildPlayerReport, movementIntervals } from '@/lib/scouting/movement-report'
import type { AnalysisManifest } from '@/lib/scouting/use-analysis-result'
import type { MovementPoint } from '@/lib/scouting/movement-breakdown'
import { zoneShares } from '../CourtZoneMap'
import MovementPerformance from '../MovementPerformance'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const players = ['One', 'Two', 'Three', 'Four'].map((name, i) => ({
  name,
  id: String(i),
  avatar: '/test.png',
}))
const tracks = players.map((p, i) => ({ ...p, key: 'p' + i, team: Math.floor(i / 2) })).reverse()
const points: MovementPoint[] = [
  {
    id: 'pt',
    number: 1,
    start: 1,
    end: 3,
    breakPoint: 'a',
    breakConverted: true,
    before: { servingTeam: 'a', sets: [{ a: 0, b: 0 }], currentGame: { a: 0, b: 0 } },
  },
]
const manifest = {
  start: 0,
  end: 10,
  broadcastOffset: 0,
  players: tracks,
  performance: Object.fromEntries(
    tracks.map((t, i) => [
      t.key,
      {
        observed_distance_m: 501 + i * 100,
        distance_m: 542 + i * 100,
        inferred_distance_m: 41,
        max_speed_kmh: 17 + i,
        average_coverage_s: 3,
      },
    ]),
  ),
} as AnalysisManifest
const intervals = movementIntervals(manifest, points)
const loads = Object.fromEntries(
  tracks.map((t, i) => {
    const track = createLoadTrack(t.key)
    track.append(
      Array.from({ length: 31 }, (_, n) => ({
        source_s: n / 10,
        segment_id: 1,
        overlay_visible: true,
        players: { [t.key]: { position_source: 'observed', court_m: [((i + 1) * n) / 10, 2] } },
      })),
    )
    return [t.key, track]
  }),
)
const source = {
  loads,
  data: Object.fromEntries(
    tracks.map((t, i) => [
      t.key,
      [1, 2, 3].map((time) => ({
        time,
        distance: i + 1,
        speed: (i + 1) * 3.6,
        duration: 1,
        segment: 1,
        heat: { '2,15': 1 },
        zoneSeconds: [0.25, 0.5, 0.25],
      })),
    ]),
  ),
  motion: Object.fromEntries(tracks.map((t) => [t.key, []])),
}
const overview = buildOverview(manifest, players, source, intervals, points)
const context = { matchId: 'example', manual: false, reportRevision: 3 }
const base = '/analysis?version=3'
const fetcher = (reportUrl = base) => {
  const stub = vi.fn(async (url: string) => {
    const part = url.split('&movement=')[1]
    if (!part)
      return Response.json({
        result: { id: 'job', manifest, movementReport: { revision: 3, url: reportUrl } },
      })
    if (part === 'overview') return Response.json(overview)
    return Response.json(
      buildPlayerReport(manifest, points, tracks[Number(part.slice(-1))], source, intervals),
    )
  })
  vi.stubGlobal('fetch', stub)
  return () =>
    stub.mock.calls
      .map(([url]) => url)
      .filter((url) => url.includes('&movement=') || url.includes('movement-'))
}
it('loads one overview when sorting and changing sets, preserving roster order', async () => {
  const reportUrl = base + '&test=rankings'
  const requests = fetcher(reportUrl)
  const props = { players, points, context, focusedPlayer: null }
  const view = render(createElement(MovementPerformance, { ...props, scope: 'all' }))
  const summary = await screen.findByText('Match movement · Full match')
  expect(screen.queryByText('Player movement ranking')).toBeNull()
  fireEvent.click(summary)
  await screen.findByText('20.0 km/h')
  expect(screen.getByText('0.80 km')).toBeTruthy()
  expect(screen.queryByText('14.4 km/h')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Sprints' }))
  view.rerender(createElement(MovementPerformance, { ...props, scope: '1' }))
  expect(screen.getAllByRole('cell', { name: '0:02' })).toHaveLength(4)
  fireEvent.click(screen.getByRole('button', { name: 'Heatmap' }))
  expect(screen.getAllByRole('img', { name: /position heatmap/ })).toHaveLength(4)
  fireEvent.click(screen.getByRole('button', { name: 'Serving' }))
  expect(screen.getAllByRole('img', { name: /position heatmap/ })).toHaveLength(2)
  expect(screen.getByRole('img', { name: 'One position heatmap' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Returning' }))
  expect(screen.getByRole('img', { name: 'Three position heatmap' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Court distribution' }))
  expect(screen.getByRole('button', { name: 'Returning' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText(/Set 1 · Points/)).toBeTruthy()
  expect(screen.getAllByRole('group', { name: /court distribution/ })).toHaveLength(2)
  expect(screen.getAllByText('No positions observed')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Heatmap' }))
  expect(screen.getByRole('img', { name: 'Three position heatmap' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Three/ }))
  expect(screen.getByRole('button', { name: 'Three' }).getAttribute('aria-pressed')).toBe('true')
  expect(requests().filter((url) => url.endsWith('=overview'))).toEqual([reportUrl + '&movement=overview'])
})
it('uses only the selected track and reuses it across point, game, set and player changes', async () => {
  const requests = fetcher()
  render(createElement(MovementPerformance, { players, points, context, scope: 'all', focusedPlayer: null }))
  await screen.findByText(/0:03 covered/)
  for (const name of ['By set', 'By game', 'By point']) {
    fireEvent.click(screen.getByRole('button', { name }))
    expect(screen.getByText(name === 'By set' ? '0.01 km' : '8.0 m')).toBeTruthy()
  }
  const picker = within(screen.getByRole('group', { name: 'Movement player' }))
  expect(picker.getAllByRole('button')).toHaveLength(4)
  expect(screen.queryByRole('combobox', { name: 'Movement player' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Braking' }))
  fireEvent.click(picker.getByRole('button', { name: 'Two' }))
  await screen.findByText('6.0 m')
  expect(picker.getByRole('button', { name: 'Two' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'Braking' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'By point' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(picker.getByRole('button', { name: 'One' }))
  await waitFor(() => expect(screen.getByText('8.0 m')).toBeTruthy())
  expect(requests().filter((url) => !url.endsWith('=overview'))).toEqual([
    base + '&movement=player-3',
    base + '&movement=player-2',
  ])
})

it('switches all four courts, links zone selections and does not reload tracking', async () => {
  const requests = fetcher()
  render(createElement(MovementPerformance, { players, points, context, scope: 'all', focusedPlayer: null }))
  await screen.findByText(/0:03 covered/)
  expect(screen.getByRole('button', { name: '3D density' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('img', { name: /Time on court map/ })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Pan' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Sprint paths' }))
  expect(screen.queryByRole('img', { name: /Time on court map/ })).toBeNull()
  expect(screen.queryByText('Court zone distribution')).toBeNull()
  expect(screen.queryByText('Attack')).toBeNull()
  const before = requests()
  fireEvent.click(screen.getByRole('button', { name: 'Court distribution' }))
  expect(screen.getAllByRole('group', { name: /court distribution/ })).toHaveLength(4)
  expect(screen.queryByRole('img', { name: /position heatmap/ })).toBeNull()
  expect(screen.getAllByText('Back court')).toHaveLength(4)
  const zones = screen.getAllByRole('button', { name: /Transition · 50%/ })
  fireEvent.pointerEnter(zones[0], { pointerType: 'mouse' })
  expect(screen.getAllByText('Transition · 0:01')).toHaveLength(4)
  expect(zones[0].getAttribute('aria-pressed')).toBe('false')
  fireEvent.pointerLeave(zones[0])
  fireEvent.keyDown(zones[0], { key: 'Enter' })
  expect(zones.every((z) => z.getAttribute('aria-pressed') === 'true')).toBe(true)
  expect(screen.getAllByText('Transition · 0:01')).toHaveLength(4)
  fireEvent.click(screen.getByRole('button', { name: 'Clear zone' }))
  expect(screen.getAllByText('0:03 in zones')).toHaveLength(4)
  fireEvent.click(screen.getByRole('button', { name: 'Heatmap' }))
  expect(screen.getAllByRole('img', { name: /position heatmap/ })).toHaveLength(4)
  expect(requests()).toEqual(before)
})
it('rounds zone shares to a whole court and leaves missing data blank', () => {
  expect(zoneShares([1, 1, 1]).percentages).toEqual(['34%', '33%', '33%'])
  expect(zoneShares([0, 0, 0]).percentages).toEqual(['—', '—', '—'])
})
