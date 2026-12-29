import { expect, it } from 'vitest'
import { guideKeys, guideSets, guideValue, guideDetails, displayGuide } from '../guide-metrics'
import { guideFacts } from '../guide-facts'
import { metricKeys } from '../player-metrics'
import { directorySortValue } from '../directory-sort'
import { aggregate } from '../model'
import { methodologyAnalysis, isClutchPoint } from '../../methodology'
import type { TimelinePoint } from '../../tracking'

const point = {
  id: 'one',
  server: 0,
  winner: 'a',
  outcome: 'forced',
  player: 3,
  forcedBy: 1,
  breakPoint: 'a',
  setPoint: { a: true, b: false },
  matchPoint: { a: true, b: false },
} as TimelinePoint
const hits = [
  { player: 0, t: 1, shot: 'serve' },
  { player: 2, t: 2, shot: 'return' },
  { player: 1, t: 3, shot: 'smash' },
  { player: 3, t: 4, shot: 'volley' },
] as const
const log = [{ id: 'one', contacts: [...hits] }] as Parameters<typeof guideFacts>[1]
const source = [{ id: 'one', observations: { version: 1 as const, serve: hits[0] }, end: { time: 5 } }]
it('offers the 44 active measures once across eight groups with no invented zeros', () => {
  expect(guideKeys).toHaveLength(44)
  expect(Object.values(guideSets)).toHaveLength(8)
  expect(Object.values(guideSets).flat().sort()).toEqual([...guideKeys].sort())
  for (const k of guideKeys) {
    expect(metricKeys).toContain(k)
    expect(guideValue(k, {})).toBeNull()
    expect(guideDetails(k, {}).result).toBe('—')
  }
})
it('credits forcing and assisting shots separately, deduplicates pressure, and includes the serve', () => {
  const [partner, f, , opponent] = guideFacts([point], log, source, () => false)
  expect(guideValue('M01', f)).toBe(1)
  expect(guideValue('M10', partner)).toBe(1)
  expect(guideValue('M08', opponent)).toBe(100)
  expect(guideValue('M02', opponent)).toBe(0)
  expect(guideValue('M12', f)).toBe(4)
  expect(f.clutch).toBe(1)
  expect(guideValue('M54', f)).toBe(100)
  expect(guideValue('M17', f)).toBe(60)
  expect(guideValue('M47', f)).toBeNull()
  expect(guideValue('M21', f)).toBeNull()
  expect(guideValue('M49', opponent)).toBeNull()
  expect(guideDetails('M49', opponent).breakdown[1][1]).toContain('0 / 1')
})
it('keeps classified counts when timestamps are absent and uses raw numeric sorting', () => {
  const [, f] = guideFacts([point], log, [], () => false)
  expect(guideValue('M06', f)).toBeNull()
  expect(guideValue('M44', f)).toBe(100)
  const summary = { ...aggregate([], []), guide: f }
  expect(directorySortValue('M02', [], summary, 1, [])).toBe(1)
  expect(guideValue('M52', f)).toBeNull()
  expect(displayGuide('M22', 33.932)).toBe('33.9%')
})

it('matches generated points for assisted finishes, errors drawn and invalid attributions', () => {
  const finishes: TimelinePoint[] = [
    { ...point, outcome: 'winner', player: 0, assistBy: 1, forcedBy: undefined },
    point,
    { ...point, forcedBy: 2 },
    { ...point, forcedBy: undefined },
    { ...point, outcome: 'unforced', forcedBy: undefined },
  ]
  const facts = guideFacts(finishes, [], [], () => false)
  const analysis = methodologyAnalysis(finishes)
  expect(facts.map((f) => guideValue('M01', f))).toEqual([1, 1, 0, 0])
  expect(analysis.players.map((p) => p.generatedPoints)).toEqual(facts.map((f) => f.production))
  expect(analysis.players[1].impact).toBe(2.5)
  expect(facts[0].clutch).toBe(5)
  expect(facts[0].pairProduction).toBe(2)
})

it('counts overlapping clutch flags once and preserves the independent Star Point weight', () => {
  const star = {
    ...point,
    star: true,
    breakPoint: null,
    setPoint: { a: false, b: false },
    matchPoint: { a: false, b: false },
    before: { phase: 'playing' },
  } as TimelinePoint
  const points = [
    star,
    { ...star, breakPoint: 'a' as const },
    point,
    { ...star, before: { phase: 'tiebreak' } } as TimelinePoint,
  ]
  expect(points.filter(isClutchPoint)).toHaveLength(3)
  expect(guideFacts(points, [], [], () => false)[0].clutch).toBe(3)
  expect(methodologyAnalysis([star]).weightedPoints).toBe(1.5)
})

it('uses combined partner travel on wins and losses for M36', () => {
  const pooled = { full: 4, fullW: 3, metres: 30, teamMetres: 80 }
  expect(guideValue('M36', pooled)).toBe(3.75)
  expect(guideDetails('M36', pooled).breakdown).toContainEqual(['Pair travel', '80 m'])
  expect(guideValue('M36', { full: 4, fullW: 3, metres: 30 })).toBeNull()
})

it('uses the right tracking denominator for all 19 metrics without flagging other guide metrics', () => {
  const f = {
    pilotMatches: 1,
    pilotPoints: 129,
    pilotSeconds: 849.3,
    obs: 767.071,
    full: 35,
    last: 114,
    reply: 140,
    replyOK: 112,
    contact3S: 51,
    thirdOnServe: 55,
    smH: 6,
    shot_smash_H: 7,
  }
  expect(guideKeys.filter((k) => guideDetails(k, f).coverage)).toHaveLength(19)
  expect(guideDetails('M22', f).coverage).toContain('90.3%')
  expect(guideDetails('M30', f).coverage).toContain('114 / 129')
  expect(guideDetails('M35', f).coverage).toContain('35 / 129 complete rallies · 27.1%')
  expect(guideDetails('M41', f).coverage).toContain('112 / 140')
  expect(guideDetails('M52', f).coverage).toContain('51 / 55')
  expect(guideDetails('M56', f).coverage).toContain('6 / 7')
  expect(guideDetails('M22', {}).result).toBe('—')
  expect(guideDetails('M32', f).empty).toBe('No eligible sample')
  expect(guideDetails('M21', f).coverage).toBeUndefined()
})

it('separates direct winners per own shot from pair wins at the five-shot boundary', () => {
  const winner: TimelinePoint = { ...point, outcome: 'winner', player: 0, forcedBy: undefined }
  const contacts = [...hits, { player: 0, t: 5, shot: 'smash' }]
  const winnerLog = [{ id: 'one', contacts }] as typeof log
  const [hitter, partner] = guideFacts([winner], winnerLog, source, () => false)
  expect(hitter.b1Own).toBe(2)
  expect(hitter.b1Direct).toBe(1)
  expect(partner.b1W).toBe(1)
  expect(partner.b1Direct).toBe(0)
  expect(guideDetails('M06', hitter).breakdown).toContainEqual(['5–9 shots', '1 / 2 · 50.0 per 100'])
  expect(guideDetails('M06', partner).breakdown).toContainEqual(['5–9 shots', '0 / 1 · 0.0 per 100'])
  expect(guideDetails('M06', partner).breakdown).toContainEqual(['20+ shots', '—'])
  const [, forcing] = guideFacts([point], log, source, () => false)
  expect(forcing.b0Direct).toBe(0)
  expect(forcing.b0Own).toBe(1)
  const [incomplete] = guideFacts([winner], winnerLog, [], () => false)
  expect(incomplete.b1Own).toBeUndefined()
})
