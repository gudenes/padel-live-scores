import { expect, it } from 'vitest'
import { hiddenOpening, matchesContinuationOrder, replayObservation, reviewedBreaks } from '../reviewed-continuation.mjs'

const chart = {
  version: '1.4', purpose: 'first-report', fullCoverage: false,
  matchId: '524abe0d-77d2-4678-8d28-d4d3bc310248',
  source: { sha256: 'df12e1147731928f6ff47730293c00da481c8e818227e3544b4c21596ccc9a8e' },
  points: Array.from({ length: 110 }, (_, i) => ({ outcome: i === 67 ? 'double_fault' : 'winner' })),
  officeReview: {
    agreementPolicy: 'core-v2', partial: [67], held: [67],
    blind: 'a763b5dff3a110b4f52894770b59e08e23cd8c815cf356dcd3bee54f80f01e0a',
  },
}

it('keeps the replay winner separate from the next double fault', () => {
  const shot = { t: 2757.3, shot: 'drop', player: 2, side: 'forehand', replayOnly: true, liveTimeMissing: true }
  const p = {
    start: shot.t, end: 2762.9, server: 3, outcome: 'winner', winner: 'b', contacts: [shot],
    incomplete: true, reviewed: true, ending: { checked: true },
    reason: 'Replay only. Drop shot.', missingOpening: 'Earlier contacts not visible.',
  }
  expect(hiddenOpening(chart, p, 67)).toBe(true)
  expect(replayObservation(chart, 67, 0)).toBe(true)
  expect(replayObservation(chart, 68, 0)).toBe(false)
  expect(hiddenOpening({ ...chart, matchId: 'other' }, p, 67)).toBe(false)
  for (const change of [{ server: 2 }, { outcome: 'forced' }, { assistBy: 3 }, { reviewed: false },
    { incomplete: false }, { end: 2763 }, { opening: { servePlacement: 'wide' } }, { contacts: [shot, shot] }]) {
    expect(hiddenOpening(chart, { ...p, ...change }, 67)).toBe(false)
  }
  for (const change of [{ liveTimeMissing: false }, { replayOnly: false }, { t: 2757 }, { player: 3 }]) {
    const changed = { ...p, contacts: [{ ...shot, ...change }] }
    expect(hiddenOpening(chart, changed, 67)).toBe(false)
    expect(reviewedBreaks(chart, changed, 67)).toBeNull()
  }
})

it('requires the frozen 98 observations with the double fault at original ordinal 67', () => {
  const points = Array.from({ length: 98 }, (_, i) => ({
    contacts: Array(i === 55 ? 0 : i === 0 ? 27 : 10),
    end: 2749, start: 2768.2, outcome: i === 55 ? 'double_fault' : 'winner',
  }))
  const tail = { points, matchId: chart.matchId, firstPoint: 12, source: chart.source }
  expect(matchesContinuationOrder(chart, tail)).toBe(true)
  expect(matchesContinuationOrder(chart, { ...tail, points: points.slice(1) })).toBe(false)
  expect(matchesContinuationOrder(chart, { ...tail, firstPoint: 13 })).toBe(false)
  expect(matchesContinuationOrder(chart, { ...tail, points: [...points].reverse() })).toBe(false)
})
