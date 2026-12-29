import { expect, it } from 'vitest'
import { reviewedUltraImport, winnerAssists } from '../winner-assists'
import { guideFacts } from '../guide-facts'
import type { TimelinePoint } from '../../tracking'
import { methodologyAnalysis } from '../../methodology'
const winner = {
  id: 'p',
  before: { phase: 'playing' },
  setPoint: { a: false, b: false },
  matchPoint: { a: false, b: false },
  server: 0,
  winner: 'a',
  player: 1,
  outcome: 'winner',
} as TimelinePoint
function measure(p: TimelinePoint, players: number[], reviewed: boolean | ReadonlyMap<number, number>) {
  const contacts = players.map((player, i) => ({
    player,
    t: i + 1,
    shot: i === 0 ? 'serve' : i === 1 ? 'return' : 'smash',
  })) as Parameters<typeof guideFacts>[1][number]['contacts']
  return winnerAssists(
    guideFacts(
      [p],
      [{ id: 'p', contacts, confidence: undefined, changes: undefined, lets: undefined }],
      [{ id: 'p', observations: { version: 1, serve: contacts[0] } }],
      () => false,
      reviewed,
    )[0],
  )
}
it('credits previous partner shots only on direct winners and never stacks assist credit', () => {
  const credited: TimelinePoint = { ...winner, assistBy: 0 }
  expect(measure(credited, [0, 2, 1], true)).toMatchObject({ sequence: 1, setup: 1, share: 1, shots: 1 })
  expect(measure(winner, [0, 2, 1], true)).toMatchObject({ sequence: 1, setup: 0, share: 0 })
  expect(measure(winner, [0, 3, 1, 2, 1], true)).toMatchObject({ sequence: 0, setup: 0, share: null })
  expect(measure({ ...winner, outcome: 'forced', forcedBy: 1, player: 3 }, [0, 2, 1, 3], true)).toMatchObject(
    { sequence: 0, setup: 0 },
  )
  expect(
    methodologyAnalysis([{ ...winner, sequenceAssistBy: 0 }], 'v1.5').players.map((p) => p.impact),
  ).toEqual([0, 1, 0, 0])
  expect(methodologyAnalysis([credited], 'v1.5').players.map((p) => p.impact)).toEqual([0.5, 0.5, 0, 0])
})
it('only accepts a reviewed decline for the exact point and partner', () => {
  const point = { ...winner, number: 69 }
  const decisions = new Map([[69, 0]])
  expect(measure(point, [0, 2, 1], decisions).setup).toBe(0)
  expect(measure({ ...point, number: 70 }, [0, 2, 1], decisions).setup).toBeNull()
  expect(measure(point, [0, 2, 1], new Map([[69, 1]])).setup).toBeNull()
})
it('distinguishes partial review from zero and checks import identity', () => {
  const id = '11793a9f-1a8a-408d-801c-190c06089f1d'
  const doc = { label: 'LabVision Ultra 1.2 / ' + id }
  expect(reviewedUltraImport(doc, 1, id)).toBe(true)
  expect(reviewedUltraImport(doc, 2, id)).toBe(false)
  expect(reviewedUltraImport(doc, 1, 'other')).toBe(false)
  expect(measure(winner, [0, 2, 1], false)).toMatchObject({
    sequence: 1,
    setup: null,
    share: null,
    setupRate: null,
  })
  expect(measure(winner, [], true)).toMatchObject({ sequence: null, setup: null })
  expect(
    winnerAssists({ complete: 12, own: 10, winnerSequences: 3, reviewedSequences: 2, setupCredits: 1 }),
  ).toMatchObject({ sequenceRate: 0.3, setup: null, reviewed: 2 })
})
