import { expect, it } from 'vitest'
import { freshDoc, replay, type Event } from '../scouting/model'
import { formatImpact, methodologyAnalysis, scoringAssist, type ScoringPoint } from '../scouting/methodology'
import { sequenceAssist } from '../scouting/sequence-assist'
import { sessionExport } from '../scouting/export'

const event: Event = {
  id: 'p',
  kind: 'point',
  at: '2026-10-10T00:00:00Z',
  player: 1,
  outcome: 'winner',
  shot: 'smash',
  smash: false,
}
const doc = { ...freshDoc(), events: [event] }
const point = replay(doc).tracking.timeline[0]
const serve = { player: 0, t: 1, shot: 'serve' as const }
const rally = { id: 'p', observations: { version: 1 as const, serve } }
const shots: Parameters<typeof sequenceAssist>[1] = [
  serve,
  { player: 2, shot: 'return', t: 2 },
  { player: 1, shot: 'smash', t: 3 },
]
const winner: ScoringPoint = { ...point, sequenceAssistBy: sequenceAssist(point, shots, rally, false) }

it('shares a third-ball winner from the sequence, keeping the raw tag, production and original methodology intact', () => {
  expect(winner.sequenceAssistBy).toBe(0)
  expect(methodologyAnalysis([winner]).series[0].values).toEqual([0, 1, 0, 0])
  const result = methodologyAnalysis([winner], 'v2.0')
  expect(result.series[0].values).toEqual([0.5, 0.5, 0, 0])
  expect(result.players.map((p) => p.generatedPoints)).toEqual([0, 1, 0, 0])
  expect(scoringAssist(winner, 'v2.0')).toBe(0)
  const payload = sessionExport('test', [], 1, doc, 'v2.0', [winner])
  expect(payload.playerImpact).toEqual(result)
  expect(payload.summary.tracking.timeline[0].assistBy).toBeUndefined()
})

it('preserves fractional credit on an assisted forcing shot at match point', () => {
  const forced = {
    ...point,
    outcome: 'forced',
    forcedBy: 1 as const,
    player: 2 as const,
    matchPoint: { a: true, b: false },
  }
  const assistant = sequenceAssist(forced, [...shots, { player: 2, shot: 'block', t: 4 }], rally, false)
  const p = { ...forced, sequenceAssistBy: assistant }
  expect(assistant).toBe(0)
  const result = methodologyAnalysis([p], 'v2.0')
  expect(result.series[0].values).toEqual([0.625, 0.625, -1.25, 0])
  expect(result.players.map((p) => p.impact)).toEqual([0.625, 0.625, -1.25, 0])
  expect(formatImpact(result.players[0].impact)).toBe('0.625')
  expect(methodologyAnalysis([p], 'v1.5').series[0].values).toEqual([0, 1.25, -1.25, 0])
})

it('uses saved attribution only for missing evidence, and never gives the finisher a self-assist', () => {
  const tagged = { ...point, assistBy: 0 as const }
  expect(sequenceAssist(point, shots, rally, true)).toBeUndefined()
  expect(sequenceAssist(point, shots.slice(1), rally, false)).toBeUndefined()
  expect(scoringAssist(tagged, 'v2.0')).toBe(0)
  const complete = sequenceAssist(
    point,
    [...shots, { player: 3, shot: 'lob', t: 4 }, { player: 1, shot: 'volley', t: 5 }],
    rally,
    false,
  )
  expect(complete).toBeNull()
  expect(scoringAssist({ ...tagged, sequenceAssistBy: complete }, 'v2.0')).toBeUndefined()
  expect(scoringAssist({ ...tagged, sequenceAssistBy: 1 }, 'v2.0')).toBeUndefined()
})
