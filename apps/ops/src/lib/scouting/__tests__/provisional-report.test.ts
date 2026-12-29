import { describe, expect, it, vi } from 'vitest'
import { loadResearch } from '@/lib/lab-vision/ultra/research'
import { provisionalReport } from '../provisional-report'

vi.mock('@/lib/db', () => ({ pgPool: () => { throw Error('Unexpected database call') } }))
vi.mock('@/lib/lab-vision/ultra/research', () => ({ loadResearch: vi.fn() }))
vi.mock('@/lib/lab-vision/ultra/standard14', () => ({}))
vi.mock('@/lib/lab-vision/ultra/tracking-predecessor', () => ({}))
vi.mock('@/lib/match-video-storage', () => ({}))

import { reviewedReleases } from '../reviewed-releases'
describe.each(reviewedReleases)('Reviewed regular match $match', ({ match: id }) => {
  it('only considers an explicitly released ID with an authoritative empty scout read', async () => {
    vi.mocked(loadResearch).mockClear()
    expect(await provisionalReport('unlisted', null)).toBeNull()
    expect(await provisionalReport(id, undefined)).toBeNull()
    for (const source of ['admin','video'] as const) {
      expect(await provisionalReport(id, { source, canResume: false, session: {
        document: {}, revision: 1, players: [], updated_at: '2026-12-29',
      } })).toBeNull()
    }
    expect(loadResearch).not.toHaveBeenCalled()
  })

  it('never promotes an absent or different research revision', async () => {
    vi.mocked(loadResearch).mockResolvedValueOnce(null)
    expect(await provisionalReport(id, null)).toBeNull()
    vi.mocked(loadResearch).mockResolvedValueOnce({ s: { digest: '0'.repeat(64) } } as Awaited<ReturnType<typeof loadResearch>>)
    expect(await provisionalReport(id, null)).toBeNull()
  })
})
