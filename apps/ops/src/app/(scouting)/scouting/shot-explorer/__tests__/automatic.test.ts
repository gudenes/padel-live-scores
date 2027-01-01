import { expect, it, vi } from 'vitest'
import { frameTimes, automaticFrame, automaticKey } from '../automatic'
import type { Point } from '../catalog'

const query = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
it('uses only timed contacts and clamps the seek to the rally start', () => {
  const times = frameTimes([
    {
      number: 42,
      start: 30,
      items: [
        { index: 1, time: 30.02 },
        { index: 5, time: 41 },
      ],
    } as Point,
  ])
  expect([...times.entries()]).toEqual([
    ['42-1', 30],
    ['42-5', 40.9],
    ['42-cover', 40.9],
  ])
})
it('keeps auto images separate by revision and refuses missing recordings before reading storage', async () => {
  const id = '00000000-0000-0000-0000-000000000001'
  expect(automaticKey(id, 1, '42-5')).not.toBe(automaticKey(id, 2, '42-5'))
  query.mockResolvedValue({ rows: [] })
  await expect(automaticFrame(id, 2, '42-5')).rejects.toThrow('Recording unavailable')
  expect(query).toHaveBeenCalledWith(expect.stringContaining("v.match_kind='canonical'"), [id, 2])
})
