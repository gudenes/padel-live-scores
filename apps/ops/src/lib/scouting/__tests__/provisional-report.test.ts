import { describe, expect, it, vi } from 'vitest'
import { loadResearch } from '@/lib/lab-vision/ultra/research'
import { provisionalReport } from '../provisional-report'

vi.mock('@/lib/db', () => ({ pgPool: () => { throw Error('Unexpected database call') } }))
vi.mock('@/lib/lab-vision/ultra/research', () => ({ loadResearch: vi.fn() }))
vi.mock('@/lib/lab-vision/ultra/standard14', () => ({}))
vi.mock('@/lib/lab-vision/ultra/tracking-predecessor', () => ({}))
vi.mock('@/lib/match-video-storage', () => ({}))

const id = '15cb140c-58a4-4285-b8a4-cbc1f7318734'
describe('Provisional regular match view', () => {
  it('only considers an explicitly released ID with an authoritative empty scout read', async () => {
    expect(await provisionalReport('0d298c57-6016-40f0-9ba3-25c766d8273e', null)).toBeNull()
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
