import { expect, it } from 'vitest'
import { directoryExtras } from '../directory-extras'
import { metricKeys, metricValue, presets, rateComparison } from '../player-metrics'
import { aggregate, type Match } from '../model'
it('ignores unfinished sets and counts pressure situations from both sides', () => {
  const finished = {
    players: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
    score: '6–7  6–4  7–6',
    winner: 'a',
    stats: Array(4).fill({ shots: {} }),
    points: [],
  } as unknown as Match
  const list = [finished, { ...finished, score: '6–7  6–0  4–3', winner: null }]
  expect(directoryExtras(list, 'b')).toMatchObject({
    ties: 2,
    tiesWon: 1,
    thirds: 1,
    thirdsWon: 1,
    sets: 3,
    setsWon: 2,
    comebacks: 1,
    firstLost: 1,
  })
  expect(directoryExtras(list, 'd')).toMatchObject({
    ties: 2,
    tiesWon: 1,
    thirds: 1,
    thirdsWon: 0,
    sets: 3,
    setsWon: 1,
    comebacks: 0,
    firstLost: 0,
  })
})
it('keeps unsampled data absent and real zeros visible', () => {
  const empty = aggregate([], [])
  for (const k of metricKeys)
    expect(metricValue(k, [], empty, 0, [])).toBe(['matches', 'scouted'].includes(k) ? 0 : null)
  expect(metricValue('saved', [], { ...empty, breakFaced: 5 }, 0, [])).toBe(0)
  for (const keys of Object.values(presets)) expect(new Set(keys).size).toBe(keys.length)
})

it('compares bars with peers in percentage points and respects the metric direction', () => {
  expect(rateComparison('winRate', 0.55, 0.5)).toEqual({ delta: 5, tone: 'close' })
  expect(rateComparison('winRate', 0.45, 0.5)).toEqual({ delta: -5, tone: 'close' })
  expect(rateComparison('winRate', 0.551, 0.5)?.tone).toBe('better')
  expect(rateComparison('winRate', 0.449, 0.5)?.tone).toBe('worse')
  expect(rateComparison('smashErrorRate', 0.02, 0.1)).toEqual({ delta: -8, tone: 'better' })
  expect(rateComparison('recoveredRate', 0.1, 0)?.tone).toBe('worse')
  expect(rateComparison('winRate', 1, null)).toBeNull()
})
