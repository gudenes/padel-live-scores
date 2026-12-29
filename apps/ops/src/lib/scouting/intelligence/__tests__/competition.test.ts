import { expect, it } from 'vitest'
import type { Snapshot } from '../cache'
import { competitionData, competitionQuery, readCompetition, validCompetition } from '../competition'
import { guideDetails, guideValue } from '../guide-metrics'
import { readSavedView, sameSearch } from '../saved-player-views'

const history = [
  ['a', 'P1', 'riyadh'],
  ['b', 'major', 'rome'],
  ['c', 'p2', 'paris'],
  ['d', 'finals', 'barcelona'],
  ['e', 'fip_gold', 'city'],
  ['a', null, null],
  ['f', 'p1', 'other-year'],
].map(([id, level, tournamentId], i) => ({
  id,
  level,
  tournamentId,
  manual: !tournamentId,
  tournament: 'Same name',
  date: i === 6 ? '2025-03-01' : '2026-03-01',
  scouted: true,
}))
const snapshot = {
  history,
  matches: history.map(({ id, date, manual }) => ({ id, date, manual })),
  people: [],
  excluded: 0,
} as unknown as Snapshot
it('uses exact edition IDs and joins canonical and manual records separately', () => {
  const data = competitionData(snapshot, '2026', {
    circuit: 'premier',
    tiers: 'major,p1',
    tournament: 'riyadh',
  })
  expect(data.matches.map((m) => [m.id, m.manual])).toEqual([['a', false]])
  expect(data.history.map((h) => h.tournamentId)).toEqual(['riyadh'])
  expect(data.options.tournaments.map((t) => t.id).sort()).toEqual(['riyadh', 'rome'])
  expect(competitionData(snapshot, '2026', { circuit: 'fip', tournament: 'riyadh' }).matches).toHaveLength(0)
  expect(competitionData(snapshot, '2026', { circuit: 'other' }).matches[0].manual).toBe(true)
})
it('combines tiers within a circuit and retains all-season coverage', () => {
  expect(competitionData(snapshot, '2026', { circuit: 'premier' }).matches).toHaveLength(4)
  expect(
    competitionData(snapshot, '2026', { circuit: 'premier', tiers: 'p1,major' }).matches.map((m) => m.id),
  ).toEqual(['a', 'b'])
  expect(competitionData(snapshot, '', { tiers: 'p1' }).matches).toHaveLength(2)
  expect(competitionData(snapshot, '2026', {}).matches).toHaveLength(6)
})
it('normalizes duplicate selections and preserves them in saved player views', () => {
  const scope = readCompetition(
    new URLSearchParams('circuit=premier&tiers=p1,major&tiers=p1&tournament=rome'),
  )
  expect(competitionQuery(scope)).toBe('circuit=premier&tiers=major%2Cp1&tournament=rome')
  expect(validCompetition({ tiers: 'p1/major' })).toBe(false)
  const { search } = readSavedView({ id: 's', name: 'Rome', rules: [], search: scope })
  expect(search).toMatchObject(scope)
  expect(sameSearch(search, { ...search, tiers: 'p2' })).toBe(false)
})
it('keeps the displayed components additive and preserves unrounded rates', () => {
  for (const [direct, drawn, own] of [
    [505, 328, 7742],
    [645, 415, 10000],
    [1, 1, 3],
    [0, 2, 7],
    [1, 0, 16],
    [0, 0, 100],
  ]) {
    const facts = { direct, drawn, finishes: direct + drawn, own, complete: 1 }
    const [sum, a, b] = (['M05', 'M06', 'M07'] as const).map((k) =>
      Math.round(Number(guideDetails(k, facts).result) * 10),
    )
    expect(a + b).toBe(sum)
    expect(sum).toBe(Math.round((1000 * (direct + drawn)) / own))
    expect(guideValue('M07', facts)).toBeCloseTo((100 * drawn) / own, 10)
  }
})

import { rallyLength } from '../rally-length'
it('distributes all complete rallies and separates a loss from a missing band', () => {
  const results = rallyLength({ complete: 3, b0: 1, b1: 1, b2: 1, b0W: 1 })!
  expect(results.map((x) => x.tenths)).toEqual([334, 333, 333, 0, 0])
  expect(results.map((x) => x.winRate)).toEqual([100, 0, 0, null, null])
  expect(rallyLength({ complete: 0 })).toBeNull()
})
