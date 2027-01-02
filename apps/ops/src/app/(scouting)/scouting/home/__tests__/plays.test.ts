import { seasonMix } from '../season-mix'
import type { PlayerSummary } from '@/lib/scouting/intelligence/player-metrics'
import { expect, it } from 'vitest'
import { matchTactics } from '@/lib/scouting/intelligence/player-tactics'
import { aggregate, type Match } from '@/lib/scouting/intelligence/model'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import { playsFor } from '../plays'

function game(credit: boolean, forced = false, missingTime = false) {
  const point = {
    id: 'p',
    number: 1,
    before: { phase: 'playing', currentGame: { a: 0, b: 0 } },
    setPoint: { a: false, b: false },
    matchPoint: { a: false, b: false },
    winner: 'a',
    server: 0,
    player: forced ? 3 : 1,
    outcome: forced ? 'forced' : 'winner',
    forcedBy: forced ? 1 : undefined,
    assistBy: credit ? 0 : undefined,
    shot: 'volley',
  } as TimelinePoint
  const tactics = matchTactics([point], {
    rallies: [
      {
        id: 'p',
        point,
        end: { time: 6 },
        touches: (forced ? [2, 1, 3] : [2, 1]).map((player, j) => ({
          player,
          order: [0, 1, 2, 3],
          snapshot: { time: missingTime ? 0 : j + 2 },
        })),
        observations: {
          version: 1,
          serve: { player: 0, t: 1 },
          taps: [
            { index: 0, player: 2, shot: 'return' },
            { index: 1, player: 1, shot: 'volley' },
          ],
        },
      },
    ],
  })
  return {
    id: 'm',
    winner: 'a',
    score: '6–0  6–0',
    date: '2026-03-04',
    players: ['Coello', 'Tapia', 'Lebron', 'Augsburger'].map((name) => ({ id: name, name })),
    points: [point],
    tactics,
  } as unknown as Match
}
it('selects only reviewed setups and separates winner sequences from forced errors', () => {
  const credited = game(true)
  const plays = playsFor([credited], 'Coello', '2026')
  expect(plays.setupAssists?.point?.steps.map((h) => h.slot)).toEqual([0, 2, 1])
  expect(plays.sequenceAssists?.point?.id).toBe('p')
  expect(plays.M05).toBeUndefined()
  const sequence = playsFor([game(false)], 'Coello', '2026')
  expect(sequence.sequenceAssists?.point?.id).toBe('p')
  expect(sequence.setupAssists).toBeUndefined()
  const forced = game(true, true)
  expect(playsFor([forced], 'Coello', '2026').sequenceAssists).toBeUndefined()
  const finish = playsFor([forced], 'Tapia', '2026')
  expect(finish.M05?.point?.ending).toBe('Forced error')
  expect(finish.M05?.players).toEqual(['Coello', 'Tapia', 'Lebron', 'Augsburger'])
  expect(finish.M05?.slot).toBe(1)
  expect(finish.M05?.note).toContain('Tapia hit 1 of the 4 shots')
  expect(playsFor([credited], 'Tapia', '2026').M05?.point?.ending).toBe('Winner')
  expect(finish.M06).toBeUndefined()
})
it('skips manual, mismatched and interrupted sources and still supports match examples', () => {
  const m = game(true)
  expect(playsFor([{ ...m, manual: true }], 'Coello', '2026')).toEqual({})
  expect(playsFor([m], 'Coello', '2025')).toEqual({})
  const result = playsFor([game(true, false, true)], 'Coello', '2026')
  expect(result.setupAssists).toBeUndefined()
  expect(result.wins?.match).toBe('m')
  expect(result.wins?.point).toBeUndefined()
})

it('keeps in-progress and tracking examples within their own evidence', () => {
  const m = game(true)
  const unfinished = playsFor([{ ...m, winner: null }], 'Tapia', '2026')
  expect(unfinished.inProgress?.match).toBe('m')
  expect(unfinished.wins).toBeUndefined()
  const measured = playsFor(
    [{ ...m, guideTracking: [{ pilotPoints: 20, pilotMatches: 1, net: 30, obs: 100, pilotSeconds: 120 }] }],
    'Coello',
    '2026',
  )
  expect(measured.M22?.measurement?.value).toBe('30.0%')
  expect(measured.M22?.point).toBeUndefined()
  expect(measured.M30).toBeUndefined()
})

it('only uses a terminal shot for metrics supported by that tag, preferring complete points', () => {
  const m = game(true)
  const tagged = { ...m, tactics: undefined, points: [{ ...m.points[0], player: 'Tapia', shot: 'volley' }] }
  const examples = playsFor([tagged], 'Tapia', '2026')
  expect(examples.volley?.point?.finalOnly).toBe(true)
  expect(examples.M06).toBeUndefined()
  expect(examples.sequenceAssists).toBeUndefined()
  expect(playsFor([tagged, m], 'Tapia', '2026').volley?.point?.steps.length).toBe(3)
})
it('uses the right populations for assist, finish, pressure, and shot length splits', () => {
  const s: PlayerSummary = {
    ...aggregate([], []),
    guide: {
      complete: 100,
      own: 190,
      winnerSequences: 12,
      setupCredits: 5,
      reviewedSequences: 12,
      direct: 9,
      drawn: 4,
      b0: 20,
      b1: 45,
    },
    breakFaced: 8,
    breakSaved: 3,
  }
  expect(seasonMix('setupAssists', s, [])).toMatchObject({ a: 5, b: 7 })
  expect(seasonMix('M05', s, [])).toMatchObject({ a: 9, b: 4 })
  expect(seasonMix('saved', s, [])).toMatchObject({ a: 3, b: 5 })
  expect(seasonMix('M12', s, [])).toMatchObject({ a: 65, b: 35 })
  expect(seasonMix('M22', s, [])).toBeUndefined()
})
