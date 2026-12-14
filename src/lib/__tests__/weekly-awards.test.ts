import { afterEach, expect, it, vi } from 'vitest'
const { local } = vi.hoisted(() => ({ local: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('../local-weekly-awards', () => ({ readLocalWeeklyAwards: local }))
import { readWeeklyAwards } from '../weekly-awards'
import { CONFIRMED_WEEKLY_AWARDS } from '../confirmed-weekly-awards'
import { selectWeeklyAward } from '../play-weekly-award'
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
it('publishes the approved winner and prize in production without reading local files', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  const records = await readWeeklyAwards()
  expect(records).toEqual(CONFIRMED_WEEKLY_AWARDS)
  expect(local).not.toHaveBeenCalled()
  expect(selectWeeklyAward(records, 0, new Date('2026-12-02T10:00:00Z'))).toMatchObject({
    id: 'mexico-major-2026-first-week', winnerUserId: '67f8d80f-6e6f-4e27-a203-2465e117cd7a',
    prize: { en: '€50 Amazon voucher' }, nextEvent: { en: 'Next up: Premier Finals' }, weekEnd: '2026-12-01',
  })
})
it('allows local overrides only in development and falls back to the published record', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  local.mockResolvedValueOnce([{ id: 'local' }]).mockResolvedValueOnce([])
  expect(await readWeeklyAwards()).toEqual([{ id: 'local' }])
  expect(await readWeeklyAwards()).toEqual(CONFIRMED_WEEKLY_AWARDS)
})

it('switches to the Finals champion at Madrid midnight and preserves the Mexico award', () => {
  const cutoff = new Date('2026-12-13T23:00:00Z')
  const select = (week: number, now = cutoff) => selectWeeklyAward(CONFIRMED_WEEKLY_AWARDS, week, now)
  expect(select(0, new Date(cutoff.getTime() - 1))?.id).toBe('mexico-major-2026-first-week')
  const latest = select(0)
  expect(latest).toMatchObject({
    id: 'premier-finals-2026', winnerUserId: 'e315a9bc-a14a-4a57-a84c-d551e28a37fe',
    firstChampion: false, weekStart: '2026-12-07', weekEnd: '2026-12-13', weekOffset: 1,
    prize: { en: '€50 Amazon voucher' }, winningReason: { en: expect.stringContaining('+3,829 Guacas') },
    artwork: '/play/celebrations/eric-amazon-50-v1.png',
  })
  expect(latest?.nextEvent).toBeUndefined()
  expect(select(1)).toEqual(latest)
  expect(select(2)).toBeNull()
  expect(select(3)?.id).toBe('mexico-major-2026-first-week')
})
