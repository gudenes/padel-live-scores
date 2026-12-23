import { expect, it } from 'vitest'
import { benchmarks } from '../benchmarks'
import { rateBenchmarks } from '../rate-benchmarks'
import type { Match, Person } from '../model'

const players = ['a', 'b', 'c', 'd'].map(
  (id, i) => ({ id, category: 'men', side: i % 2 ? 'left' : 'right' }) as Person,
)
const game = {
  id: 'final',
  score: '7–6 3–6 6–2',
  players,
  winner: 'a',
  manual: false,
  partial: false,
  points: [{ winner: 'a' }, { winner: 'b' }, { winner: 'b' }],
  impact: [1, 2, 3, 4],
  stats: players.map((_, i) => ({
    winners: 10,
    unforced: 5,
    smashes: 10,
    smashWinners: i + 1,
    smashPointsWon: 6,
    smashErrors: 1,
    smashRecoveredByRival: 2,
  })),
  breaks: { a: { won: 2, total: 5, saved: 3, faced: 4 }, b: { won: 1, total: 4, saved: 3, faced: 5 } },
  deciders: [
    { rule: 'star-point', total: 3, a: 2, b: 1 },
    { rule: 'golden-point', total: 2, a: 1, b: 1 },
  ],
} as unknown as Match

it('matches detail benchmarks, including side, team eligibility and player exclusion', () => {
  const index = rateBenchmarks()
  const other = { ...game, id: 'second', players: players.map((p) => ({ ...p, id: p.id + '2' })) }
  const sample = [
    game,
    other,
    { ...game, manual: true },
    { ...game, partial: true },
    { ...game, winner: null },
  ]
  sample.forEach(index.record)
  for (const p of players) {
    const profile = benchmarks(sample, [p])
    const ticks = index.forPlayer(p)!
    for (const [key, field] of [
      ['saved', 'saved'],
      ['breaks', 'breaks'],
      ['stars', 'star'],
      ['smash', 'smash'],
    ] as const) {
      const ref = profile[field]
      expect(ticks[key]).toMatchObject({ numerator: ref.numerator, denominator: ref.denominator })
    }
  }
  expect(index.forPlayer({ ...players[0], id: 'outsider', category: 'women' })).toEqual({})
})

it('counts team opportunities once and distinguishes zero from a missing peer rate', () => {
  const index = rateBenchmarks()
  index.record(game)
  const t = index.forPlayer(players[0])!
  expect(t.winRate).toMatchObject({ numerator: 0, denominator: 1 })
  expect(t.sets).toMatchObject({ numerator: 1, denominator: 3 })
  expect(t.tiebreak).toMatchObject({ numerator: 0, denominator: 1 })
  expect(t.thirds).toMatchObject({ numerator: 0, denominator: 1 })
  expect(t.deciders).toMatchObject({ numerator: 2, denominator: 5 })
  expect(t.pointRate).toMatchObject({ numerator: 2, denominator: 3 })
  expect(t.smashEffect).toEqual({ numerator: 6, denominator: 10, side: 'right' })
  expect(index.forPlayer({ ...players[0], side: null })?.smashEffect).toBeUndefined()
  expect(index.forPlayer(players[2])?.comebacks).toBeUndefined()
})
