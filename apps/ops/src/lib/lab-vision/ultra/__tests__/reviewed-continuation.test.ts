import { expect, it } from 'vitest'
import { continuation, hiddenOpening } from '../reviewed-continuation.mjs'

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
