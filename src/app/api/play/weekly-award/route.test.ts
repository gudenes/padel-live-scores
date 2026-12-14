import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const { access, readAwards, table } = vi.hoisted(() => ({ access: vi.fn(), readAwards: vi.fn(), table: vi.fn() }))
vi.mock('@/lib/play-access', () => ({ requirePlayAccess: access }))
vi.mock('@/lib/weekly-awards', () => ({ readWeeklyAwards: readAwards }))
vi.mock('../_shared', () => ({ playNotFound: () => new Response(null, { status: 404 }) }))
import { GET } from './route'
const winner = '11111111-1111-1111-1111-111111111111'
const award = { id: 'first', status: 'confirmed', weekStart: '2026-11-23', winnerUserId: winner, prize: { en: 'Confirmed prize' }, winningReason: { en: 'Confirmed reason' } }
const request = (week = '0') => new Request(`http://localhost:3012/api/play/weekly-award?week=${week}`)

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-01T10:00:00Z')); vi.clearAllMocks()
  readAwards.mockResolvedValue([award])
  access.mockResolvedValue({ userId: winner, supabase: { from: table } })
  table.mockImplementation((name: string) => {
    const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: name === 'profiles' ? { id: winner, display_name: 'Actual member' } : { user_id: winner }, error: null }) }
    query.select.mockReturnValue(query); query.eq.mockReturnValue(query)
    return query
  })
})
afterEach(() => vi.useRealTimers())
it('keeps the existing access gate and validates week input', async () => {
  access.mockResolvedValueOnce(null)
  expect((await GET(request())).status).toBe(404)
  expect(readAwards).not.toHaveBeenCalled()
  for (const week of ['-1', '1.5', '521', 'bad']) expect((await GET(request(week))).status).toBe(400)
})
it('uses the saved member identity and personalizes only the authenticated winner', async () => {
  const response = await GET(request())
  expect(table).toHaveBeenCalledWith('profiles')
  expect(table).not.toHaveBeenCalledWith('play_access')
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  expect(await response.json()).toMatchObject({ award: { winnerName: 'Actual member', isWinner: true, prize: award.prize, weekOffset: 1 } })
  access.mockResolvedValueOnce({ userId: 'other', supabase: { from: table } })
  expect((await (await GET(request())).json()).award.isWinner).toBe(false)
})
it('does not invent an award when configuration is absent or the week does not match', async () => {
  readAwards.mockResolvedValueOnce([])
  expect((await (await GET(request())).json()).award).toBeNull()
  expect((await (await GET(request('2'))).json()).award).toBeNull()
  expect(table).not.toHaveBeenCalled()
})
it('rejects missing profiles and returns a retryable error for invalid configuration', async () => {
  table.mockImplementation(() => { const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }; query.select.mockReturnValue(query); query.eq.mockReturnValue(query); return query })
  expect((await (await GET(request())).json()).award).toBeNull()
  readAwards.mockRejectedValueOnce(new Error('invalid_json'))
  expect((await GET(request())).status).toBe(503)
})
