import { expect, it } from 'vitest'
import type { TimelinePoint } from '../tracking'
import { guideFacts } from '../intelligence/guide-facts'
import { rallySummary } from '../rally-summary'

const interrupted = 'c2f9a4f4-2e95-8726-a91e-ff39017fd05b'
const clock = [
  3027.13, 3028.26, 3029.61, 3030.83, 3032.02, 3034.17, 3034.91, 3035.8, 3042.06,
  3043.91, 3046.34, 3047.62, 3050.9, 3051.36, 3052.55, 3053.38, 3054.66,
]
const players = [2, 1, 2, 0, 2, 1, 2, 0, 2, 0, 2, 0, 3, 1, 3, 1, 3]
function sample(id: string, times = clock) {
  const point = {
    id, before: { phase: 'playing' }, setPoint: { a: false, b: false }, matchPoint: { a: false, b: false },
    server: 2, winner: 'a', player: 3, outcome: 'forced', forcedBy: 1, previousPlayer: 1,
  } as TimelinePoint
  const contacts = times.map((t, i) => ({
    t, player: players[i], shot: i === 0 ? 'serve' : i === 1 ? 'return' : 'groundstroke',
  })) as Parameters<typeof guideFacts>[1][number]['contacts']
  const log = { id, contacts, confidence: undefined, changes: undefined, lets: undefined }
  const rally = { id, observations: { version: 1 as const, serve: contacts[0] }, end: { time: 3055.65 } }
  return { point, log, rally }
}

it('keeps the Bordeaux outcome and all hits but excludes P72 from timing and length', () => {
  const rows = [sample(interrupted), sample('another-run')]
  const args: Parameters<typeof rallySummary> = [
    rows.map(r => r.point), rows.map(r => r.log), rows.map(r => r.rally), () => false,
  ]
  const summary = rallySummary(...args)!
  expect(summary.points).toBe(2)
  expect(summary.completePoints.map(p => p.id)).toEqual(['another-run'])
  expect(summary.complete).toBe(1)
  expect(summary.timed).toBe(1)
  expect(summary.contacts).toBe(17)
  expect(summary.gaps.count).toBe(16)
  expect(rows[0].log.contacts).toHaveLength(17)
  const facts = guideFacts(...args)
  expect(facts[3].errors).toBe(2)
  expect(facts[1].created).toBe(2)
  expect(facts[0].points).toBe(2)
})

it('rejects either remaining cut and permits a continuous revision', () => {
  for (const [first, second, complete] of [[true, false, false], [false, true, false], [false, false, true]]) {
    const times = [...clock]
    if (!first) times[5] = 3033
    if (!second) times[8] = 3037
    const { point, log, rally } = sample(interrupted, times)
    expect(!!rallySummary([point], [log], [rally], () => false)).toBe(complete)
  }
})

it.each(['450e7a2e-94b8-8d4a-a87f-2cb20466a8cb', 'a05aff11-55f9-87ee-a3a0-686aca669a6b'])(
  'excludes the México cut from both review and signed report for %s', (id) => {
    const times = clock.map((t, i) => i < 7 ? 1899.39 + i : 1926.7 + (i - 7))
    const { point, log, rally } = sample(id, times)
    expect(rallySummary([point], [log], [rally], () => false)).toBeFalsy()
    for (const restored of [sample(id), sample('another-match', times)]) {
      expect(rallySummary([restored.point], [restored.log], [restored.rally], () => false)?.complete).toBe(1)
    }
  },
)
