import { expect, it } from 'vitest'
import { hiddenOpening, matchesContinuationOrder, reviewedOpportunities } from '../reviewed-continuation.mjs'

const source = { sha256: '94b263897532214317dd99bff30f4b0b15e50d7224e0366ef2f5950551bca725' }
const matchId = '77bcbeff-b91a-454f-acbe-08caaa92dfb9'
const points = Array.from({ length: 69 }, (_, i) => ({
  ordinal: i + 12, end: 600 + i, contacts: Array(i < 49 ? 8 : 7).fill({}),
}))
const tail = { firstOrdinal: 12, source, matchId, points }
const chart = {
  source, matchId, fullCoverage: false, purpose: 'first-report', version: '1.4',
  points: [...Array(11), ...points],
  officeReview: {
    partial: [12, 43, 45, 65, 69],
    blind: 'cbe8df06039d43a6359fcaf6a21a227e52e7ca8fe3a2e608caa841c9fccaf60d',
  },
}

it('requires every original ordinal, ending and the correct recording', () => {
  expect(matchesContinuationOrder(chart, tail)).toBe(true)
  expect(matchesContinuationOrder(chart, { ...tail, points: points.slice(1) })).toBe(false)
  expect(matchesContinuationOrder(chart, { ...tail, points: [...points].reverse() })).toBe(false)
  expect(matchesContinuationOrder(chart, { ...tail, source: { sha256: 'wrong' } })).toBe(false)
  expect(matchesContinuationOrder(chart, { ...tail, points: [{ ...points[0], end: 603 }, ...points.slice(1)] })).toBe(false)
  expect(reviewedOpportunities(chart)).toEqual({ serves: [12, 43, 45, 65, 69], returns: [69] })
  expect(reviewedOpportunities({ ...chart, matchId: 'other' })).toBeNull()
})

it('preserves a single visible long return and refuses invented attempts and placements', () => {
  const p = {
    start: 1847.5, end: 1849.733333, server: 0, reviewed: true, incomplete: true,
    winner: 'a', outcome: 'unforced', returnFailure: 'long', ending: { checked: true },
    missingOpening: 'Broadcast resumes on the visible return.',
    contacts: [{ shot: 'return', t: 1847.5, player: 3 }], opening: { returnGlass: 'after' },
  }
  expect(hiddenOpening(chart, p, 45)).toBe(true)
  for (const change of [{ server: 1 }, { outcome: 'winner' }, { returnFailure: 'net' }, { firstFault: 1840 },
    { opening: { servePlacement: 'wide' } }, { unresolved: true }, { ending: { checked: false } },
    { contacts: [...p.contacts, ...p.contacts] }]) expect(hiddenOpening(chart, { ...p, ...change }, 45)).toBe(false)
  expect(hiddenOpening(chart, p, 43)).toBe(false)
})
