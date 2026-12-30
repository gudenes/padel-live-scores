import { describe, expect, it } from 'vitest'
import { matchesRoster, type Report } from '../report'

const cases = [
  {
    matchId: 'ad17b4e4-bf48-45a4-a849-623fa184bd8f',
    digest: 'c6a0666fc08da7290f4ca5b9db4988f3794e1db981b6b7bc0c3e3861060e53f8',
    slot: 3, id: '3f700d1f-eb2b-41fb-a057-dd738bcd13fe',
    full: 'Leandro Roman Augsburger', short: 'Leandro Augsburger',
  },
  {
    matchId: 'c7bdf859-55b9-4db5-8979-81477e2caba0',
    digest: 'ccaf0dfbd51b8e9d35e926f3ad8c451e4c3910bf810e0207a12070ca20930198',
    slot: 2, id: 'b7166116-0e19-410a-9fc4-59a9581a5bec',
    full: 'Jorge Nieto Ruiz', short: 'Jorge Nieto',
  },
]

describe.each(cases)('reviewed directory spelling $short', rule => {
  const players = ['One', 'Two', 'Three', 'Four'].map((name, i) =>
    i === rule.slot ? { name: rule.full, id: rule.id } : { name, id: String(i) })
  const directory = players.map((p, i) => i === rule.slot ? { ...p, name: rule.short } : p)
  const report = {
    matchId: rule.matchId, digest: rule.digest, players, file: { includeBallTracking: true },
    evidence: { chart: { officeReview: {} }, delivery: { local: {} } },
  } as unknown as Report
  const row = { players: directory }

  it('accepts either recorded spelling without mutating the frozen names', () => {
    expect(matchesRoster(report, row)).toBe(true)
    expect(matchesRoster(report, { players })).toBe(true)
    expect(players[rule.slot].name).toBe(rule.full)
    expect(directory[rule.slot].name).toBe(rule.short)
  })

  it('requires the reviewed local tracking, exact match and receipt', () => {
    expect(matchesRoster({ ...report, matchId: 'other' }, row)).toBe(false)
    expect(matchesRoster({ ...report, digest: 'other' }, row)).toBe(false)
    expect(matchesRoster({ ...report, evidence: undefined }, row)).toBe(false)
    expect(matchesRoster({ ...report, file: { includeBallTracking: false } }, row)).toBe(false)
    const unreviewed = structuredClone(report)
    delete unreviewed.evidence!.chart.officeReview
    expect(matchesRoster(unreviewed, row)).toBe(false)
  })

  it('rejects substitutions, reordering and any further name differences', () => {
    for (const i of [0, rule.slot]) {
      for (const change of [{ id: 'other' }, { name: 'other' }]) {
        const replace = (list: typeof players) => list.map((p, j) => i === j ? { ...p, ...change } : p)
        expect(matchesRoster(report, { players: replace(directory) })).toBe(false)
        expect(matchesRoster({ ...report, players: replace(players) }, row)).toBe(false)
      }
    }
    const swap = (list: typeof players) => [list[0], list[1], list[3], list[2]]
    expect(matchesRoster(report, { players: swap(directory) })).toBe(false)
    expect(matchesRoster({ ...report, players: swap(players) }, { players: swap(directory) })).toBe(false)
  })
})
