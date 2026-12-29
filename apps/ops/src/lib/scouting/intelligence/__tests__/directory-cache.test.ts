import { beforeEach, expect, it, vi } from 'vitest'
import { freshDoc } from '../../model'
import { cache, invalidateIntelligence } from '../cache'
import { directory } from '../directory'
import { intelligenceData } from '../data'

const query = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
// These fixtures model a healthy, empty release index without external storage.
vi.mock('../../office-publication', () => ({ officeMatchIds: async () => [] }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))

const players = ['a', 'b', 'c', 'd'].map((id) => ({
  id,
  name: id,
  country: null,
  avatar_url: null,
  ranking: null,
  category: null,
}))
const session = {
  source: 'admin',
  match_id: 'game',
  manual: false,
  version: 'v1',
  players,
  date: '2026-01-01',
  document: {
    ...freshDoc(),
    events: [
      { id: 'one', at: '2026-01-01T10:00:00Z', kind: 'point', player: 0, outcome: 'winner', smash: false },
    ],
  },
}
function prepare(sessions: unknown[], name = 'a') {
  query
    .mockResolvedValueOnce({ rows: [{ version: cache.generation }] })
    .mockResolvedValueOnce({ rows: [{ ...players[0], name }, ...players.slice(1)] })
    .mockResolvedValueOnce({ rows: sessions })
    .mockResolvedValueOnce({
      rows: [
        {
          id: 'game',
          playerIds: ['a', 'b', 'c', 'd'],
          names: [],
          status: 'finished',
          winner: 1,
          date: '2026-01-01',
        },
      ],
    })
    .mockResolvedValueOnce({ rows: [] })
}

beforeEach(() => {
  query.mockReset()
  cache.projections.clear()
  cache.current = undefined
  invalidateIntelligence()
})

it('shares a refresh, reuses only unchanged session projections and reloads profiles', async () => {
  prepare([session])
  const [first, second] = await Promise.all([intelligenceData(), intelligenceData()])
  expect(first).toBe(second)
  expect(query).toHaveBeenCalledTimes(5)
  expect(first.matches[0].points).toHaveLength(1)
  const pairs = directory(first, '2026', true)
  expect(pairs.summaries.get('a~b')?.matches).toBe(1)
  expect(pairs.summaries.has('a~c')).toBe(false)
  expect(pairs.historyStats.get('a~b')?.wins).toEqual([true])
  expect(directory(first, '2025', true).records).toHaveLength(0)
  invalidateIntelligence()
  prepare([{ ...session, document: null }], 'renamed')
  const refreshed = await intelligenceData()
  expect(query.mock.calls[7][1][0]).toEqual(['v1'])
  expect(refreshed.matches[0].points).toBe(first.matches[0].points)
  expect(refreshed.matches[0].players[0].name).toBe('renamed')
  expect(first.matches[0].players[0].name).toBe('a')
  invalidateIntelligence()
  prepare([{ ...session, version: 'v2', document: freshDoc() }])
  expect((await intelligenceData()).matches).toHaveLength(0)
  expect(cache.projections.has('v1')).toBe(false)
  invalidateIntelligence()
  prepare([])
  expect((await intelligenceData()).history[0].scoutingStatus).toBeUndefined()
  expect(cache.projections.size).toBe(0)
})

it('retries failed refreshes and respects a save during a pending load', async () => {
  query.mockRejectedValueOnce(Error('temporary')).mockResolvedValue({ rows: [] })
  await expect(intelligenceData()).rejects.toThrow('temporary')
  prepare([session])
  const request = intelligenceData()
  invalidateIntelligence()
  await request
  prepare([])
  expect((await intelligenceData()).matches).toHaveLength(0)
  expect(query).toHaveBeenCalledTimes(11)
})

it('preserves the prior pair calculation for a repeated ID in historical data', async () => {
  prepare([session])
  const source = await intelligenceData()
  const data = {
    ...source,
    history: [...source.history, { ...source.history[0], playerIds: ['a', 'a', 'c', 'd'] }],
  }
  const index = directory(data, '2026', true)
  expect(index.summaries.get('a~a')?.matches).toBe(1)
  expect(index.historyStats.get('a~a')?.total).toBe(2)
})

it('checks versions after idle time and bounds reuse even when they match', async () => {
  prepare([session])
  const first = await intelligenceData()
  cache.freshUntil = 0
  query.mockResolvedValueOnce({ rows: [{ version: cache.generation }] })
  expect(await intelligenceData()).toBe(first)
  expect(query).toHaveBeenCalledTimes(6)
  cache.freshUntil = 0
  cache.reloadAt = 0
  prepare([{ ...session, document: null }])
  expect(await intelligenceData()).not.toBe(first)
  expect(query).toHaveBeenCalledTimes(11)
})

it('uses one outstanding directory query even when startup and users request it together', async () => {
  let active = 0, peak = 0
  query.mockImplementation(async () => {
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
    return {rows: []}
  })
  await Promise.all(Array.from({length: 12}, () => intelligenceData()))
  expect(peak).toBe(1)
  expect(query).toHaveBeenCalledTimes(5)
})
