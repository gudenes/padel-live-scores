import { gzipSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { publishedMovement } from '../profile-tracking'
import { appendFrames, profileMovement, type TimedRally } from '../profile-movement'
import type { Match } from '../model'

const { query, read } = vi.hoisted(() => ({ query: vi.fn(), read: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
vi.mock('@/lib/lab-vision/movement-publication', () => ({
  reportStore: () => ({ read, close: vi.fn() }),
  movementVersion: (job: { id: string }, revision: number) => job.id + '-' + revision,
}))
it('never joins an old match revision, changed job or wrong player to a profile', async () => {
  const match = { id: 'match', sessionRevision: 2, players: [{ id: 'p' }], video: true } as Match
  const job = { match_id: 'match', id: 'job', revision: 1 }
  query.mockResolvedValue({ rows: [job] })
  expect((await publishedMovement([match], 'p')).partial).toBe(true)
  expect(read).not.toHaveBeenCalled()
  job.revision = 2
  const packet = (id: string) =>
    gzipSync(
      JSON.stringify({
        version: 'job-2',
        players: [{ id, movement: { heat: { '2,12': 10 } } }, null, null, null],
      }),
    )
  read.mockResolvedValueOnce(packet('other')).mockResolvedValue(packet('p'))
  expect((await publishedMovement([match], 'p')).values.size).toBe(0)
  const updated = { ...match }
  expect((await publishedMovement([updated], 'p')).values.get('match')).toEqual({ heat: { '2,12': 10 } })
  job.id = 'new-job'
  expect((await publishedMovement([updated], 'p')).values.size).toBe(0)
})
it('uses saved match roles, complete time windows and observed depth bands only', () => {
  const rows: Parameters<typeof appendFrames>[0] = []
  appendFrames(
    rows,
    Array.from({ length: 31 }, (_, i) => ({
      source_s: i / 10,
      segment_id: 1,
      overlay_visible: true,
      players: { p: { position_source: 'observed', court_m: [2, i < 10 ? 12 : i < 20 ? 14 : 17] } },
    })),
    'p',
  )
  const speed = [1, 2, 3].map((time) => ({
    time,
    duration: 1,
    speed: 1,
    distance: 1,
    segment: 1,
    heat: { '2,12': 1 },
  }))
  const points = [
    { start: 0, end: 1, n: 1, server: 0, hits: [] },
    { start: 1, end: 2, n: 2, server: 2, hits: [{ shot: 'return', slot: 0 }] },
    { start: 2.1, end: 3, n: 3, server: 1, hits: [] },
  ] as TimedRally[]
  const data = profileMovement(rows, speed, [], points, 0)
  expect(data.zones.seconds).toEqual([1, 1, 1])
  expect(data.zones.entries).toEqual([0, 1, 1])
  expect(data.team.serving).toMatchObject({ points: 2, tracked: 1, seconds: [1, 0, 0] })
  expect(data.personal.serving.points).toBe(1)
  expect(data.personal.returning).toMatchObject({ points: 1, tracked: 1, seconds: [0, 1, 0] })
})
