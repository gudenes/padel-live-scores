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
