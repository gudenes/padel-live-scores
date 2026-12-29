import { expect, it } from 'vitest'
import { matchesPlayerRules, parsePlayerRules } from '../player-views'
import { readSavedView, savedViewChanges } from '../saved-player-views'
import { aggregate, type Person } from '../model'
import { filterValue, filterMetric, metricSections } from '../metric-filters'
import { guideKeys } from '../guide-metrics'
const person = { id: 'p', country: 'ES', ranking: 14 } as Person
const sample = {
  summary: {
    ...aggregate([], []),
    matches: 7,
    wins: 4,
    losses: 3,
    points: 100,
    winners: 12,
    guide: {
      points: 100,
      classified: 98,
      production: 1,
      ue: 4,
      clutchW: 3,
      clutch: 5,
      pilotPoints: 90,
      obs: 300,
      net: 101.98,
    },
  },
  total: 10,
  recent: [true, false],
}
const rule = (field: string, value: string, operator = 'gte') => ({ field, value, operator })
const view = (rules: unknown[], match = 'all') => parsePlayerRules(JSON.stringify({ match, rules }))
it('offers the complete guide once and filters on displayed units', () => {
  const keys = metricSections.flatMap((g) => g.keys)
  expect(keys.filter((k) => guideKeys.includes(k as (typeof guideKeys)[number]))).toHaveLength(44)
  expect(guideKeys.every((k) => filterMetric(k) && keys.includes(k))).toBe(true)
  expect(filterValue('winRate', person, sample)).toBe(57.1)
  expect(filterValue('winners', person, sample)).toBe(12)
  expect(filterValue('M44', person, sample)).toBe(60)
  expect(filterValue('M22', person, sample)).toBe(34)
  expect(filterValue('M02', person, sample)).toBe(-3)
})
it('mixes view attributes, sample minima and inclusive thresholds across saved views', () => {
  const rules = [
    rule('scouted', '7'),
    rule('country', 'ES', 'is'),
    rule('M44', '60'),
    rule('M44', '60', 'lte'),
    rule('M02', '-3', 'is'),
  ]
  const saved = readSavedView({ ...view(rules), name: 'A', id: 'a' })
  const restored = parsePlayerRules(savedViewChanges(saved).rules!)
  expect(matchesPlayerRules(person, restored, sample)).toBe(true)
  expect(matchesPlayerRules({ ...person, country: 'AR' }, restored, sample)).toBe(false)
  expect(matchesPlayerRules(person, view([...rules, rule('scouted', '8')]), sample)).toBe(false)
  expect(matchesPlayerRules(person, view([rule('scouted', '8'), rule('M44', '60')], 'any'), sample)).toBe(
    true,
  )
})
it('distinguishes no data from a measured zero and rejects invalid inputs', () => {
  expect(matchesPlayerRules(person, view([rule('M06', '0', 'lte')]), sample)).toBe(false)
  expect(matchesPlayerRules(person, view([rule('M06', '', 'missing')]), sample)).toBe(true)
  expect(matchesPlayerRules(person, view([rule('M44', '', 'present')]), sample)).toBe(true)
  expect(
    matchesPlayerRules(person, view([rule('M44', '0', 'is')]), {
      ...sample,
      summary: { ...sample.summary, guide: { points: 5, clutch: 1, clutchW: 0 } },
    }),
  ).toBe(true)
  for (const x of [
    rule('M44', '101'),
    rule('M44', '-1'),
    rule('M06', 'abc'),
    rule('M21', '4'),
    rule('M02', '3.5'),
    rule('M99', '0'),
    rule('M01', '1', 'contains'),
    rule('points', 'NaN'),
  ])
    expect(() => view([x])).toThrow()
})

it('matches two-decimal assist rates in the table', () => {
  const pooled = {
    ...sample,
    summary: {
      ...sample.summary,
      guide: { complete: 980, own: 2032, winnerSequences: 54, reviewedSequences: 54, setupCredits: 22 },
    },
  }
  expect(filterValue('sequencePer100', person, pooled)).toBe(2.66)
  expect(filterValue('setupPer100', person, pooled)).toBe(1.08)
})
