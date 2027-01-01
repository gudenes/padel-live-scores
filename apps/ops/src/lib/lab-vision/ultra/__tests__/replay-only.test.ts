import { expect, it } from 'vitest'
import { hiddenOpening, replayObservation, reviewedBreaks } from '../reviewed-continuation.mjs'

const caseFor = (mexico: boolean) => ({
  version: '1.4', purpose: 'first-report', fullCoverage: false,
  matchId: mexico ? 'fae145a3-b7c1-4f77-acbc-74b690da12ab' : 'bdf928e1-36d2-4864-9ea5-18fe2eb1a143',
  source: { sha256: mexico
    ? '798890910a16526deba11ef2227dc421c67dfdb666c4c167a2515c3ab296efcb'
    : 'd5aab9117e5eb62180ec44040439727051fea4e3f0295e363ac63ff08b4c1b9f' },
  points: Array(mexico ? 100 : 213),
  officeReview: {
    agreementPolicy: 'core-v2', partial: [mexico ? 48 : 99], held: [mexico ? 48 : 99],
    blind: mexico
      ? '11128c5ed6ca5f14eccabf00284bcd8d5d7492ee484125b3a65c3757c419b2ca'
      : 'c1bdf36b02e4a2bd9237efb466f048da63674e53eb65e3724efc7867997df1be',
  },
})
const reviewed = { reviewed: true, server: 3, ending: { checked: true }, incomplete: true }
const replay = { replayOnly: true, liveTimeMissing: true }

it('accepts only the measured break and the replay suffix of México P48', () => {
  const chart = caseFor(true)
  const contacts = [
    [1899.8, 3, 'serve'], [1900.8, 0, 'return'], [1901.69, 3, 'volley'], [1902.6, 0, 'groundstroke'],
    [1903.9, 3, 'groundstroke'], [1904.8, 1, 'volley'], [1905.39, 3, 'volley'],
    [1926.7, 0, 'smash'], [1929.3, 2, 'wall'], [1932.5, 1, 'volley'],
  ].map(([t, player, shot], i) => ({ t, player, shot, ...(i >= 7 ? replay : {}) }))
  const p = { ...reviewed, reason: 'Live feed freezes after the seventh shot', outcome: 'forced', contacts,
    end: 1934.6, missingExchanges: [{ after: 1905.39, before: 1926.7 }] }
  expect(reviewedBreaks(chart, p, 48)).toEqual([7])
  expect(replayObservation(chart, 48, 6)).toBe(false)
  expect(replayObservation(chart, 48, 7)).toBe(true)
  for (const changed of [{ assistBy: 0 }, { incomplete: false }, { missingExchanges: [] }, { end: 1934.5 },
    { reviewed: false }, { contacts: contacts.slice(1) }])
    expect(reviewedBreaks(chart, { ...p, ...changed }, 48)).toBeNull()
  contacts[8].liveTimeMissing = false
  expect(reviewedBreaks(chart, p, 48)).toBeNull()
})

it('preserves the five replay shots in Cancún without manufacturing a serve or return', () => {
  const chart = caseFor(false)
  const contacts = [
    [3724.76, 0, 'wall'], [3725.56, 3, 'volley'], [3726.44, 1, 'lob'], [3727.52, 2, 'smash'], [3729.8, 1, 'smash'],
  ].map(([t, player, shot]) => ({ t, player, shot, ...replay }))
  const p = { ...reviewed, start: 3724.76, end: 3730.12, contacts, reason: 'Replay only. Last exchange.',
    missingOpening: 'Live serve and return unavailable.' }
  expect(hiddenOpening(chart, p, 99)).toBe(true)
  expect(hiddenOpening({ ...chart, source: { sha256: 'changed' } }, p, 99)).toBe(false)
  expect(hiddenOpening(chart, { ...p, opening: { returnType: 'lob' } }, 99)).toBe(false)
  expect(hiddenOpening(chart, { ...p, start: 3697.84 }, 99)).toBe(false)
  contacts[0].shot = 'return'
  expect(hiddenOpening(chart, p, 99)).toBe(false)
})
