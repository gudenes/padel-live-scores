import { it, expect, vi, beforeEach } from 'vitest'
import { GET } from '@/app/api/internal/scouting-intelligence/route'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), data: vi.fn(), profile: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/scouting-permissions', () => ({ canViewReports: (user: unknown) => !!user }))
vi.mock('../data', () => ({ intelligenceData: mocks.data }))
vi.mock('../profile-source', () => ({ profileAnalysis: mocks.profile }))

const get = (player: string) =>
  GET(new Request('https://example.test/api?analysis=1&year=2026&player=' + player))
const match = { id: 'm', date: '2026-03-24', players: [{ id: 'p' }], playerIds: ['p'] }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ user: { id: '1' } })
  const matches = [match, { ...match, date: '2025-03-24' }, { ...match, players: [], playerIds: [] }]
  mocks.data.mockResolvedValue({ people: [{ id: 'p' }], matches, history: matches })
  mocks.profile.mockResolvedValue({ matches: 1 })
})
it('checks report access before loading either source', async () => {
  mocks.auth.mockResolvedValue(null)
  expect((await get('p')).status).toBe(401)
  expect(mocks.data).not.toHaveBeenCalled()
  expect(mocks.profile).not.toHaveBeenCalled()
})
it('rejects unknown players and returns private analysis scoped to player and season', async () => {
  expect((await get('missing')).status).toBe(404)
  expect(mocks.profile).not.toHaveBeenCalled()
  const response = await get('p')
  expect(response.status).toBe(200)
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  expect(mocks.profile).toHaveBeenCalledWith('p', [match])
  expect(await response.json()).toEqual({ matches: 1 })
})
it('limits on-demand analysis to the tournament and tiers in the profile URL', async () => {
  const other = { ...match, id: 'other' }
  mocks.data.mockResolvedValue({
    people: [{ id: 'p' }],
    matches: [match, other],
    history: [
      { ...match, level: 'p1', tournament: 'Riyadh', tournamentId: 'riyadh' },
      { ...other, level: 'major', tournament: 'Rome', tournamentId: 'rome' },
    ],
  })
  const response = await get('p&circuit=premier&tiers=p1,major&tournament=riyadh')
  expect(response.status).toBe(200)
  expect(mocks.profile).toHaveBeenCalledWith('p', [match])
})
