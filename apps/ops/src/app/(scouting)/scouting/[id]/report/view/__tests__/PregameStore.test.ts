import { it, expect, afterEach, vi } from 'vitest'
import { createPregameStore } from '../pregame-store'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const body = (year = '2026') =>
  Response.json({ year, players: [1, 2, 3, 4] }, { headers: { 'X-Pregame-Valid-Ms': '60000' } })
it('shares pending loads and returns cached results when reopening the report tab or season', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn(async (url: string) => body(url.split('year=')[1]))
  vi.stubGlobal('fetch', fetch)
  const store = createPregameStore()
  const a = store.load('match', '')
  expect(store.load('match', '')).toBe(a)
  const data = await a
  expect(store.peek('match', '')).toBe(data)
  expect(await store.load('match', '2026')).toBe(data)
  expect((await store.load('match', '2025')).year).toBe('2025')
  expect(await store.load('match', '')).toBe(data)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(createPregameStore().peek('match', '')).toBeUndefined()
  expect(store.peek('other', '')).toBeUndefined()
  vi.advanceTimersByTime(60001)
  expect(store.peek('match', '')).toBeUndefined()
  await store.load('match', '')
  expect(fetch).toHaveBeenCalledTimes(3)
})
it('never saves failed results and can retry', async () => {
  const fetch = vi
    .fn(async () => body())
    .mockResolvedValueOnce(Response.json({ error: 'Unavailable' }, { status: 503 }))
  vi.stubGlobal('fetch', fetch)
  const store = createPregameStore()
  await expect(store.load('match', '')).rejects.toThrow('Unavailable')
  expect(store.peek('match', '')).toBeUndefined()
  await expect(store.load('match', '')).resolves.toHaveProperty('year', '2026')
  expect(fetch).toHaveBeenCalledTimes(2)
})
