import { describe, it, expect, vi, afterEach } from 'vitest'
import { summarizeProfile, type Rally, type Sample } from '../profile-analysis'
import { nativeSample, profileAnalysis } from '../profile-source'
import { matchTactics } from '../player-tactics'
import { profileRallies } from '../profile-rallies'
import type { Match } from '../model'
import type { TimelinePoint } from '../../tracking'
import { stats, extremes } from '@/app/(scouting)/scouting/players/analysis/smashStats'

const movement = vi.hoisted(() => vi.fn())

const contacts = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('../profile-tracking', () => ({ publishedMovement: movement }))
vi.mock('../profile-locations', () => ({ publishedContacts: contacts }))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

const player = '00000000-0000-4000-8000-000000000001'
const ids = [player, 'partner', 'opponent', 'other']
const point: Rally = {
  n: 12,
  server: 0,
  winner: 'a',
  outcome: 'winner',
  side: 'left',
  serve: 'wide',
  dir: 'parallel',
  hits: [
    { slot: 0, shot: 'serve' },
    { slot: 2, shot: 'return', flight: 'lob' },
    { slot: 0, shot: 'smash', kind: 'power', xy: [8, 4] },
    { slot: 3, shot: 'lob' },
    { slot: 0, shot: 'smash', kind: 'x3', xy: [4, 7] },
  ],
}
const sample: Sample = { id: 'm', stage: 'Tournament', slot: 0, rallies: [point] }
const fixture = {
  id: 'm',
  manual: false,
  winner: 'a',
  players: ids.map((id) => ({ id })),
  tactics: { [profileRallies]: [point] },
} as unknown as Match
describe('player-specific tactical data', () => {
  it('counts attempts, immediate conversions and unique point wins separately', () => {
    const r = summarizeProfile([sample])
    expect(r.attempts.map((a) => [a.result, a.cell])).toEqual([
      ['continued', 5],
      ['winner', 7],
    ])
    expect(stats(r.attempts)).toMatchObject({ made: 1, n: 2, points: 1, won: 1 })
    expect(r.replies).toMatchObject([{ third: 'Player', cell: 5, lost: false }])
    expect(r.serve).toMatchObject([{ side: 'left', zone: 'wide', count: 1, wins: 1 }])
    expect(summarizeProfile([{ ...sample, slot: 2 }]).return).toMatchObject([{ zone: 'parallel', wins: 0 }])
    expect(summarizeProfile([{ ...sample, slot: 1 }]).attempts).toEqual([])
  })
  it('attributes only immediate opponent errors, and keeps missing positions outside zones', () => {
    const rallies = [
      { ...point, outcome: 'forced', hits: [...point.hits, { slot: 3, shot: 'block' }] },
      {
        ...point,
        n: 13,
        winner: 'b',
        outcome: 'unforced',
        hits: [{ slot: 0, shot: 'smash', xy: [11, 0] as [number, number] }],
      },
    ]
    const { attempts } = summarizeProfile([{ ...sample, rallies }])
    expect(attempts.map((a) => a.result)).toEqual(['continued', 'created', 'error'])
    expect(attempts[2].cell).toBe(-1)
    expect(stats(attempts)).toMatchObject({ made: 1, n: 3, points: 2, won: 1 })
    expect(extremes([])).toEqual([])
  })
  it('maps exact touch indexes only, rejects conflicting locations and preserves the private projection', () => {
    const p = {
      id: 'p',
      number: 1,
      player: 0,
      shot: 'smash',
      smash: true,
      outcome: 'winner',
      server: 0,
      winner: 'a',
      before: { phase: 'playing', currentGame: { a: 15, b: 0 } },
      opening: { servePlacement: 'wide' },
    } as TimelinePoint
    const tactics = matchTactics([p], {
      rallies: [{ id: 'p', point: {}, touches: [{ player: 0, order: [0, 1, 2, 3] }] }],
    })
    expect(JSON.stringify(tactics)).not.toContain('touchIndex')
    const location = {
      player,
      match: 'm',
      manual: false,
      shot: 'smash' as const,
      point: 'p',
      x: 8,
      y: 9,
      touch: 0,
    }
    const run = (loc: (typeof location)[]) =>
      summarizeProfile([nativeSample({ ...fixture, tactics }, player, loc)])
    expect(run([location]).attempts[0]).toMatchObject({ cell: 2, x: 8, depth: 1 })
    expect(run([location, location]).attempts[0].cell).toBe(-1)
    expect(run([{ ...location, touch: 1 }]).attempts[0].cell).toBe(-1)
    expect(run([{ ...location, player: 'partner' }]).attempts[0].cell).toBe(-1)
    expect(run([]).serve[0].side).toBe('left')
  })
  it('ignores legacy releases, unfinished sessions, private fixtures and other players', async () => {
    vi.stubEnv('SCOUT_PROFILE_RELEASE', 'legacy')
    movement.mockResolvedValue({ values: new Map(), partial: false })
    contacts.mockResolvedValue([])
    expect(await profileAnalysis(player, [])).toMatchObject({
      matches: 0,
      attempts: [],
      source: 'Match details',
    })
    const result = await profileAnalysis(player, [
      fixture,
      { ...fixture, id: 'pending', winner: null },
      { ...fixture, id: 'private', manual: true },
      { ...fixture, id: 'other', players: [] },
    ])
    expect(result).toMatchObject({ matches: 1, source: 'Match details', partial: false })
    expect(result.attempts).toHaveLength(2)
    expect(contacts).toHaveBeenLastCalledWith([fixture], player)
    expect(movement).toHaveBeenLastCalledWith([fixture], player)
  })
  it('preserves match-detail totals when tracking is missing or fails', async () => {
    movement.mockRejectedValue(new Error('Unavailable'))
    contacts.mockRejectedValue(new Error('Unavailable'))
    const result = await profileAnalysis(player, [fixture, { ...fixture, id: 'm2', partial: true }])
    expect(result).toMatchObject({ matches: 2, partialMatches: 1, partial: true, movement: { matches: 0 } })
    expect(result.attempts).toHaveLength(4)
  })
})
