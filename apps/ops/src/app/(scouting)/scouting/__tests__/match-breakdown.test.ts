import { it, expect } from 'vitest'
import { matchBreakdown, type GameResult } from '../match-breakdown'

const games: GameResult[] = Array.from({ length: 12 }, (_, i) => ({
  set: 1,
  server: i % 2 ? 2 : 1,
  winner: i % 2 ? 2 : 1,
  tiebreak: false,
}))
games.push({ set: 1, server: null, winner: 1, tiebreak: true })
it('counts tiebreaks as games but excludes them from service statistics', () => {
  expect(matchBreakdown([{ a: 7, b: 6 }], games, false, true)).toEqual([
    { label: 'Games won', left: 7, right: 6 },
    { label: 'Service holds', left: 6, right: 6 },
    { label: 'Breaks of serve', left: 0, right: 0 },
  ])
})
it('keeps breaks and service holds aligned to reversed team order', () => {
  const results: GameResult[] = games.slice(0, 8)
  results[1] = { ...results[1], winner: 1 }
  results[3] = { ...results[3], winner: 1 }
  expect(matchBreakdown([{ a: 2, b: 6 }], results, true, true)).toEqual([
    { label: 'Games won', left: 2, right: 6 },
    { label: 'Service holds', left: 2, right: 4 },
    { label: 'Breaks of serve', left: 0, right: 2 },
  ])
})
it('falls back to the score for incomplete or inconsistent game records', () => {
  const sets = [{ a: 7, b: 6 }]
  for (const results of [
    games.slice(0, 11),
    games.map((g, i) => (i === 0 ? { ...g, server: null } : g)),
    games.map((g) => ({ ...g, tiebreak: false })),
    games.map((g) => ({ ...g, set: 2 })),
  ]) {
    expect(matchBreakdown(sets, results, false, true).map((m) => m.label)).toEqual(['Sets won', 'Games won'])
  }
  expect(matchBreakdown([], [], false, false)).toEqual([])
  expect(matchBreakdown([{ a: 3, b: 1 }], [], false, false)).toEqual([
    { label: 'Games won', left: 3, right: 1 },
  ])
})
