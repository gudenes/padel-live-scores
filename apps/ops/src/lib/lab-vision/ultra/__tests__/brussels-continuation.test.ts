import { expect, it } from 'vitest'
import { hiddenOpening, matchesContinuationOrder, untimedFault } from '../reviewed-continuation.mjs'

const tail = Array.from({ length: 65 }, (_, i) => ({ sequenceNumber: 66 + i }))
const chart = {
  version: '1.4', purpose: 'first-report', fullCoverage: false,
  matchId: 'dba737fa-3f6b-4b0f-b4f1-38061600e589',
  source: { sha256: 'd3fa3b849decb6d0c925a9c4c1dd1508ab0bd58f394040cea714f3fc08cdceae' },
  points: [...Array(65), ...tail],
  officeReview: {
    blind: '88dfa827bbab0dd635ddf31e2f60410edab61281705702e949a927a66de041a0',
    partial: [7, 10, 26, 30, 35, 49, 59, 66, 69, 107], agreementPolicy: 'core-v2',
  },
}
const reviewed = { reviewed: true, incomplete: true, ending: { checked: true },
  missingOpening: 'Broadcast cuts out the live serve.' }

it('requires both copies of the complete, ordered Brussels continuation', () => {
  expect(matchesContinuationOrder(chart, { points: tail })).toBe(true)
  expect(matchesContinuationOrder(chart, { points: tail.slice(1) })).toBe(false)
  expect(matchesContinuationOrder(chart, { points: [...tail].reverse() })).toBe(false)
  expect(matchesContinuationOrder({ ...chart, points: [...Array(65), ...tail.slice().reverse()] }, { points: tail })).toBe(false)
  expect(matchesContinuationOrder({ ...chart, officeReview: {} }, { points: tail })).toBe(false)
})
it('keeps the first fault when the live serve goes unseen at P49', () => {
  const point = { ...reviewed, server: 3, start: 1813.2, firstFault: 1813.2, end: 1835.6333,
    contacts: [{ shot: 'return', t: 1823.4333, player: 1 }, ...Array(8).fill({ shot: 'volley' })] }
  expect(hiddenOpening(chart, point, 49)).toBe(true)
  for (const edit of [{ firstFault: undefined }, { firstFault: 1813.19 }, { lets: [1813.2] },
    { unresolved: true }, { opening: { servePlacement: 'wide' } }, { end: 1836 }])
    expect(hiddenOpening(chart, { ...point, ...edit }, 49)).toBe(false)
})
it('binds the six visible contacts of P66 to the gap with no serve or return', () => {
  const point = { ...reviewed, server: 2, start: 2361.8667, end: 2369.5667,
    contacts: [{ shot: 'lob', t: 2361.8667, player: 1 }, ...Array(5).fill({ shot: 'volley' })] }
  expect(hiddenOpening(chart, point, 66)).toBe(true)
  for (const edit of [{ contacts: point.contacts.slice(0, 5) }, { opening: { returnDirection: 'middle' } },
    { incomplete: false }, { start: 2361.43 }, { firstFault: 2361.43 }])
    expect(hiddenOpening(chart, { ...point, ...edit }, 66)).toBe(false)
  expect(hiddenOpening({ ...chart, source: {} }, point, 66)).toBe(false)
})
it('keeps the first fault on P35 untimed and its bound separate', () => {
  const point = { ...reviewed, hiddenFirstFault: 'First fault reaches net off camera.',
    firstFaultBound: 1297.23, untimedFaultReason: 'net', start: 1304.1333, end: 1333.7, server: 3,
    contacts: [{ shot: 'serve', t: 1304.1333, player: 3 }, { shot: 'return', player: 0, t: 1305.4, returnType: 'lob' }] }
  expect(untimedFault(chart, point, 35)).toBe(true)
  for (const edit of [{ firstFault: 1297.23 }, { incomplete: false }, { firstFaultBound: 1297.2 }, { server: 1 }])
    expect(untimedFault(chart, { ...point, ...edit }, 35)).toBe(false)
})
