import { afterEach, expect, it, vi } from 'vitest'
import { reportTracking, trackingLookup } from '../guide-pilot'
import { guideDetails, trackingKeys } from '../guide-metrics'

const { read, send } = vi.hoisted(() => ({ read: vi.fn(), send: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('node:fs/promises', () => ({ readFile: read }))
vi.mock('@/lib/match-video-storage', () => ({ videoStorage: () => ({ client: { send }, Bucket: 'test' }) }))

const players = ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id }))
const sample = {
  id: 'sample',
  revision: 2,
  rich: true,
  updated: '2026-12-01T12:00:00Z',
  slots: players.map((p) => p.id),
  stats: players.map((_, i) => ({
    all: 2,
    sec: 20,
    obs: 17,
    full: 1,
    metres: 4 + i,
    net: 6 + i,
    thirdOnServe: 1,
    contact3S: 1,
  })),
}
const session = {
  players,
  revision: 2,
  updated_at: sample.updated,
  document: { rallies: [{ point: {} }, { point: {}, undone: true }, { point: {} }] },
}
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

it('requires an exact session and excludes undone rallies and admin data', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('PLAYER_METRIC_PILOT', 'sample')
  read.mockResolvedValue(JSON.stringify([sample]))
  const report = { session, source: 'video' as const, canResume: false }
  const facts = await reportTracking('sample', report)
  expect(facts?.[0]).toMatchObject({
    pilotMatches: 1,
    pilotPoints: 2,
    teamMetres: 9,
    otherMetres: 13,
    teamNet: 13,
    thirdOnServe: 1,
  })
  expect(await reportTracking('sample', { ...report, source: 'admin' })).toBeUndefined()
  for (const change of [
    { revision: 3 },
    { updated_at: '2026-12-02T00:00:00Z' },
    { players: [...players].reverse() },
    { document: { rallies: [] } },
  ]) {
    expect(await reportTracking('sample', { ...report, session: { ...session, ...change } })).toBeUndefined()
  }
})

it('keeps coverage flags in production and retries failed or mismatched private artifacts', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('PLAYER_METRIC_PILOT', 'ignored')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  send.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({
    ContentLength: 2,
    Body: { transformToByteArray: async () => Buffer.from('[]') },
  })
  expect(await Promise.all([trackingLookup(), trackingLookup()])).toEqual([undefined, undefined])
  expect(send).toHaveBeenCalledTimes(1)
  expect(await trackingLookup()).toBeUndefined()
  expect(send).toHaveBeenCalledTimes(2)
  expect(read).not.toHaveBeenCalled()
  expect(trackingKeys).toHaveLength(19)
  for (const key of trackingKeys)
    expect(guideDetails(key, { pilotMatches: 1, pilotPoints: 2, full: 1 }).coverage).toBeTruthy()
})
