import { expect, it, vi } from 'vitest'
import type { Match } from '../model'
import { profileLocations } from '../profile-locations'
import { resolveShotMapInput } from '@/lib/lab-vision/prepare-shot-map'
import { shotMapRevision } from '@/lib/lab-vision/shot-map-publication'
const query = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
vi.mock('@/lib/match-video-storage', () => ({ videoStorage: vi.fn() }))
function example() {
  const players = ['one', 'two', 'three', 'four'].map((id) => ({ id }))
  const match = { id: 'match', manual: false, video: true, players, points: [{ id: 'p' }] } as Match
  const viewer = { manifest: { chunks: 1 }, prefix: 'track' }
  const job = {
    id: 'job',
    video_id: 'vid',
    match_id: match.id,
    match_kind: 'canonical',
    players,
    document: { rallies: [] },
    annotations: [],
    reviewed: null,
    result: { viewer },
  }
  const source = { matchId: match.id, players, originalDocument: job.document }
  const input = resolveShotMapInput(job, match.id, source, [], null)!
  const hit = {
    touchIndex: 1,
    shotType: 'smash',
    playerId: 'one',
    normalizedM: [1, 9],
    status: 'provisional',
    rallyId: 'p',
  }
  const events = [
    hit,
    { ...hit, playerId: 'two', shotType: 'lob' },
    { ...hit, shotType: 'unknown' },
    { ...hit, status: 'excluded' },
    { ...hit, normalizedM: [11, 0] },
    { ...hit, rallyId: 'deleted' },
  ]
  const data = {
    jobId: job.id,
    videoId: job.video_id,
    matchId: match.id,
    version: 1,
    events,
    revision: shotMapRevision(input),
  }
  return { match, row: { ...job, result: { viewer, shotMap: { status: 'ready', data } } } }
}
it('binds map events to the player and current rallies and reuses the query for a partner', async () => {
  const { match, row } = example()
  query.mockResolvedValueOnce({ rows: [row] })
  expect((await profileLocations([match], 'one')).locations).toEqual([
    { match: 'match', manual: false, point: 'p', x: 1, y: 9, shot: 'smash' },
  ])
  expect((await profileLocations([match], 'two')).locations).toMatchObject([{ shot: 'lob' }])
  expect((await profileLocations([match], 'other')).locations).toEqual([])
  expect(query).toHaveBeenCalledTimes(1)
})
it('excludes stale publications and mismatched matches', async () => {
  const { match, row } = example()
  row.result.shotMap.data.revision = 'old'
  query.mockResolvedValueOnce({ rows: [row] })
  expect((await profileLocations([match], 'one')).locations).toEqual([])
  const wrong = example()
  wrong.row.match_kind = 'manual'
  query.mockResolvedValueOnce({ rows: [wrong.row] })
  expect((await profileLocations([wrong.match], 'one')).locations).toEqual([])
})
it('keeps mapped returns with the hitter and out of the server’s data', async () => {
  const { match, row } = example()
  const events = row.result.shotMap.data.events
  events.push({ ...events[0], playerId: 'three', touchIndex: 0, shotType: 'return', normalizedM: [1, 3] })
  query.mockResolvedValueOnce({ rows: [row] })
  const server = await profileLocations([match], 'one')
  expect(server).not.toHaveProperty('returns')
  expect(server.locations).toHaveLength(1)
  expect((await profileLocations([match], 'three')).locations).toMatchObject([{ shot: 'return', x: 1, y: 3 }])
})
