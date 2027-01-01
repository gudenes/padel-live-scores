import { expect, it } from 'vitest'
import { continuation, hiddenOpening, matchesContinuationOrder } from '../reviewed-continuation.mjs'

const examples = [
  {
    label: 'London', matchId: '4e53d443-0230-4039-9629-19e35de67ee0',
    blind: 'f55f1a80fe0df2da79ca2d17940c1d9b85b6580a333a4a158635babd34ed860f',
    sha256: 'dd2de524cadc79c637e10c24a8f601cc37922216498bd03074c7c8223d035b28',
    n: 48, start: 1786.17, total: 109,
  },
  {
    label: 'Valencia', matchId: '9738990e-888d-497b-a3b3-e5cd873b67fe',
    blind: 'c5ae810aec17011caa1d4d061b69270850b8bff9170440305c407df93bb39f63',
    sha256: '6cefd06e0c2266dcc63750320ca368b5ac3f60bf53321cfd998ebd856b5a40f0',
    n: 94, start: 3534.8333, total: 118,
  },
]
it.each(examples)('only accepts the checked opening of the exact $label continuation', ({
  matchId, blind, sha256, n, start, total,
}) => {
  const p = {
    start, server: 0, reviewed: true, incomplete: true, ending: { checked: true },
    contacts: [{ t: start, shot: 'volley' }, { t: start + 1, shot: 'block' }],
    missingOpening: 'Broadcast resumes during the rally',
  }
  const chart = {
    version: '1.4', purpose: 'first-report', matchId, fullCoverage: false, source: { sha256 },
    officeReview: { blind, partial: [n] }, points: Array(total),
  }
  expect(continuation(chart)?.point).toBe(n)
  expect(hiddenOpening(chart, p, n)).toBe(true)
  expect(hiddenOpening(chart, p, n + 1)).toBe(false)
  for (const change of [
    { start: start + 1 }, { incomplete: false }, { reviewed: false }, { unresolved: true },
    { ending: { checked: true, unresolved: true } }, { ending: {} }, { missingOpening: '' },
    { contacts: [p.contacts[0]] }, { opening: {} }, { firstFault: 1 }, { lets: [1] },
    { contacts: [{ t: start, shot: 'serve' }, p.contacts[1]] },
  ]) expect(hiddenOpening(chart, { ...p, ...change }, n)).toBe(false)
  for (const change of [
    { source: { sha256: blind } }, { fullCoverage: true }, { matchId: 'other' },
    { version: '1.3' }, { officeReview: { blind, partial: [] } }, { points: Array(total - 1) },
    { purpose: 'benchmark' }, { officeReview: { blind: sha256, partial: [n] } },
  ]) expect(hiddenOpening({ ...chart, ...change }, p, n)).toBe(false)
})

const mexico = {
  version: '1.4', purpose: 'first-report', matchId: 'ff4418e6-adac-48b4-bcbd-336771f16f7f',
  fullCoverage: false, source: { sha256: 'c8257c10e887d5cfbf668dc3bb4002679d6a2bf57ff1713d8e96d51ef0fe245d' },
  officeReview: { blind: '2ddc002abf5b430368e138e9861d0a729a4ec266b2fae5bbf8ee9850a41fe5f6', partial: [34] },
  points: Array.from({ length: 145 }, (_, i) => ({ observationNumber: i + 1 })),
}
it('pins the first observed México volley and all eight visible contacts to P34', () => {
  const p = {
    start: 1365.93, end: 1375.93, observationNumber: 34, server: 2, reviewed: true, incomplete: true,
    ending: { checked: true }, missingOpening: 'Broadcast resumes during the rally',
    contacts: Array.from({ length: 8 }, (_, i) => ({ player: 2, t: 1365.93 + i, shot: 'volley' })),
  }
  expect(hiddenOpening(mexico, p, 34)).toBe(true)
  for (const change of [
    { start: 1365.83 }, { end: 1376 }, { observationNumber: 35 }, { opening: {} }, { incomplete: false },
    { contacts: p.contacts.slice(0, 7) }, { contacts: [{ ...p.contacts[0], player: 3 }, ...p.contacts.slice(1)] },
    { contacts: [{ ...p.contacts[0], shot: 'return' }, ...p.contacts.slice(1)] },
  ]) expect(hiddenOpening(mexico, { ...p, ...change }, 34)).toBe(false)
  expect(hiddenOpening({ ...mexico, source: { sha256: 'different' } }, p, 34)).toBe(false)
})
it('requires every original and delivered México observation in sequence', () => {
  const points = mexico.points.slice(33)
  expect(matchesContinuationOrder(mexico, { points })).toBe(true)
  for (const tail of [
    { points, firstOrdinal: 34 }, { points: points.slice(1) }, { points: [...points].reverse() },
    { points: [...points.slice(0, -1), points[0]] }, { points: Array(112) },
  ]) expect(matchesContinuationOrder(mexico, tail)).toBe(false)
  expect(matchesContinuationOrder({ ...mexico, points: [...mexico.points.slice(0, -1), {}] }, { points })).toBe(false)
})
it.each(examples)('preserves firstOrdinal on $label archives', ({ matchId, blind, total, n }) => {
  const chart = { version: '1.4', matchId, officeReview: { blind }, points: Array(total) }
  const points = Array.from({ length: total - n + 1 }, (_, i) => ({ observationNumber: n + i }))
  expect(matchesContinuationOrder(chart, { points })).toBe(false)
  expect(matchesContinuationOrder(chart, { points, firstOrdinal: n })).toBe(true)
  expect(matchesContinuationOrder(chart, { points, firstOrdinal: n - 1 })).toBe(false)
})

const linked = {
  version: '1.4', purpose: 'first-report', matchId: '1e614ac6-d451-4223-8962-ad455069527c',
  fullCoverage: false, source: { sha256: 'b0bada0bc744b1524590967871bb7ed2913ada56cae37aada4a965212674a155' },
  officeReview: { blind: '8c11c88576c2c94b86984f90a323fa633494dea7115d86d7a2c84466451b89bf', partial: [25, 70] },
  points: Array(115),
}
const returnFirst = {
  start: 925.066667, server: 1, reviewed: true, incomplete: true, ending: { checked: true },
  missingOpening: 'Opening service missing before visible return',
  opening: { returnSide: 'backhand' },
  contacts: [{ player: 3, t: 925.066667, shot: 'return', returnType: 'low' }, { player: 1, t: 926, shot: 'volley' }],
}
it('requires the full linked range and a checked visible return without any serve measurement', () => {
  const tail = { firstPoint: 25, lastPoint: 115, points: Array(91) }
  expect(matchesContinuationOrder(linked, tail)).toBe(true)
  for (const change of [{ firstPoint: 26 }, { lastPoint: 114 }, { points: Array(90) }])
    expect(matchesContinuationOrder(linked, { ...tail, ...change })).toBe(false)
  expect(hiddenOpening(linked, returnFirst, 25)).toBe(true)
  const [first, last] = returnFirst.contacts
  for (const change of [
    { server: 0 }, { contacts: [{ ...first, player: 2 }, last] }, { contacts: [{ ...first, shot: 'serve' }, last] },
    { opening: { servePlacement: 'wide' } }, { firstFault: 924 }, { contacts: [first, { ...last, shot: 'return' }] },
    { contacts: [first, { ...last, returnType: 'low' }] }, { reviewed: false }, { incomplete: false },
  ]) expect(hiddenOpening(linked, { ...returnFirst, ...change }, 25)).toBe(false)
  expect(hiddenOpening(linked, returnFirst, 70)).toBe(false)
})
it('verifies both Miami resumption contacts and rejects invented returns and shifted times', () => {
  const chart = { ...linked, matchId: '6c2ac81b-e7cf-4f18-b162-3b4680b2d907', points: Array(179),
    source: { sha256: '35670c5955f8366314feaaeb2b8ac21ecc8926994a382e363e2af2d62baaf329' },
    officeReview: { blind: 'ef70c436adf2f497b6647e22d758612fb741e93a8af35c261072a950aa27075f', partial: [81, 155] } }
  expect(matchesContinuationOrder(chart, { firstOrdinal: 81, points: Array(99) })).toBe(true)
  for (const [n, start, end, server, player, shot, length] of [
    [81, 3187.08, 3195.52, 3, 3, 'volley', 8], [155, 5851.6, 5860.84, 1, 2, 'groundstroke', 7],
  ] as const) {
    const contacts = Array.from({ length }, (_, i) => ({ player, t: start + i, shot }))
    const p = { ...returnFirst, opening: undefined, start, end, server, contacts }
    expect(hiddenOpening(chart, p, n)).toBe(true)
    for (const change of [{ start: start + .2 }, { contacts: contacts.slice(1) }, { server: 0 },
      { opening: { returnSide: 'backhand' } }, { end: end - .1 }])
      expect(hiddenOpening(chart, { ...p, ...change }, n)).toBe(false)
  }
})
it('retains the independently observed service rotation across all Asunción cuts', () => {
  expect(continuation(linked)?.gaps?.map(({ n, server }) => [n, server])).toEqual([
    [25, 1], [39, 0], [51, 3], [54, 3], [60, 1], [68, 0], [70, 0], [73, 2], [79, 1], [109, 3],
  ])
})
