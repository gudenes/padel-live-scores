import { expect, it } from 'vitest'
import { hiddenOpening, reviewedBreaks } from '../reviewed-continuation.mjs'

const valladolid = {
  version: '1.4', purpose: 'first-report', fullCoverage: false,
  matchId: '7cab8ada-7da1-47e9-9884-79de7cd3008b',
  source: { sha256: 'ed7a869ef4b0f34c586e2622999965345aa9bf234e589e96425765dec60a35d4' },
  points: Array(108),
  officeReview: {
    blind: 'cb6fce918f2f39259dba02d0896cb276a5c519ebdb7225da902bd659482b08cf',
    held: [13], partial: [13, 97], agreementPolicy: 'core-v2',
  },
}
it('preserves only the verified interruptions in valladolid', () => {
  const chart = valladolid
  const point = {
    reviewed: true, incomplete: true, ending: { checked: true },
    server: 2, end: 561.85, outcome: 'unforced',
    missingExchanges: [{after: 558.43, before: 559.8}],
    contacts: [
      { t: 553.9, player: 2, shot: 'serve' },
      { t: 554.9, player: 0, shot: 'return' },
      { t: 555.57, player: 3, shot: 'volley' },
      { t: 557.13, player: 1, shot: 'groundstroke' },
      { t: 557.72, player: 3, shot: 'volley' },
      { t: 558.43, player: 1, shot: 'groundstroke' },
      { t: 559.8, player: 0, shot: 'lob' },
    ],
  }
  const check = (patch: object) => reviewedBreaks(chart, { ...point, ...patch }, 13)
  expect(check({})).toEqual([6])
  expect(check({ incomplete: false })).toBeNull()
  expect(check({ assistBy: 1 })).toBeNull()
  expect(check({ missingExchanges: [] })).toBeNull()
  expect(check({ contacts: [...point.contacts].reverse() })).toBeNull()
  expect(check({ contacts: point.contacts.slice(1) })).toBeNull()
  expect(reviewedBreaks(chart, point, 1)).toBeNull()
  expect(reviewedBreaks({ ...chart, source: {} }, point, 13)).toBeNull()
  expect(reviewedBreaks({ ...chart, matchId: 'other' }, point, 13)).toBeNull()
  expect(reviewedBreaks({ ...chart, officeReview: {} }, point, 13)).toBeNull()
  point.contacts[2].player = 1
  expect(check({})).toBeNull()
  point.contacts[2].player = 3
  point.contacts[2].t += 0.1
  expect(check({})).toBeNull()
})

const bordeaux = {
  version: '1.4', purpose: 'first-report', fullCoverage: false,
  matchId: '01fe2102-d989-4d52-8520-17744ba1c75b',
  source: { sha256: '3b52936bb6bc80371d2d6f7be2722bfa0a4c76802444403beeb61d671af28ee1' },
  points: Array(163),
  officeReview: {
    blind: 'e70e7db00a913e207f2ef0e03aec739ee5ed738a8c38679bbe28cdca2d1a6585',
    held: [72], partial: [72, 97], agreementPolicy: 'core-v2',
  },
}
it('preserves only the verified interruptions in bordeaux', () => {
  const chart = bordeaux
  const point = {
    reviewed: true, incomplete: true, ending: { checked: true },
    server: 2, end: 3055.65, outcome: 'forced',
    missingExchanges: [{after: 3032.02, before: 3034.17}, {after: 3035.8, before: 3042.06}],
    contacts: [
      { t: 3027.13, player: 2, shot: 'serve' },
      { t: 3028.26, player: 1, shot: 'return' },
      { t: 3029.61, player: 2, shot: 'groundstroke' },
      { t: 3030.83, player: 0, shot: 'groundstroke' },
      { t: 3032.02, player: 2, shot: 'half_volley' },
      { t: 3034.17, player: 1, shot: 'block' },
      { t: 3034.91, player: 2, shot: 'volley' },
      { t: 3035.8, player: 0, shot: 'groundstroke' },
      { t: 3042.06, player: 2, shot: 'vibora' },
      { t: 3043.91, player: 0, shot: 'lob' },
      { t: 3046.34, player: 2, shot: 'bandeja' },
      { t: 3047.62, player: 0, shot: 'lob' },
      { t: 3050.9, player: 3, shot: 'bajada' },
      { t: 3051.36, player: 1, shot: 'block' },
      { t: 3052.55, player: 3, shot: 'groundstroke' },
      { t: 3053.38, player: 1, shot: 'volley' },
      { t: 3054.66, player: 3, shot: 'wall' },
    ],
  }
  const check = (patch: object) => reviewedBreaks(chart, { ...point, ...patch }, 72)
  expect(check({})).toEqual([5, 8])
  expect(check({ incomplete: false })).toBeNull()
  expect(check({ assistBy: 1 })).toBeNull()
  expect(check({ missingExchanges: [] })).toBeNull()
  expect(check({ contacts: [...point.contacts].reverse() })).toBeNull()
  expect(check({ contacts: point.contacts.slice(1) })).toBeNull()
  expect(reviewedBreaks(chart, point, 1)).toBeNull()
  expect(reviewedBreaks({ ...chart, source: {} }, point, 72)).toBeNull()
  expect(reviewedBreaks({ ...chart, matchId: 'other' }, point, 72)).toBeNull()
  expect(reviewedBreaks({ ...chart, officeReview: {} }, point, 72)).toBeNull()
  point.contacts[2].player = 1
  expect(check({})).toBeNull()
  point.contacts[2].player = 2
  point.contacts[2].t += 0.1
  expect(check({})).toBeNull()
})

it('allows just the observed missed return on Valladolid point 97', () => {
  const point = {
    reviewed: true, incomplete: true, ending: { checked: true }, server: 0,
    start: 3351.83, end: 3352.65, outcome: 'unforced', returnFailure: 'net',
    opening: { returnTechnique: 'chiquita' },
    contacts: [{ player: 2, t: 3351.83, shot: 'return' }],
    missingOpening: 'The service impact is hidden by the broadcast.',
  }
  expect(hiddenOpening(valladolid, point, 97)).toBe(true)
  expect(hiddenOpening(valladolid, { ...point, outcome: 'winner' }, 97)).toBe(false)
  expect(hiddenOpening(valladolid, { ...point, opening: { serveDirection: 'wide' } }, 97)).toBe(false)
  expect(hiddenOpening(valladolid, { ...point, returnFailure: 'miss' }, 97)).toBe(false)
  expect(hiddenOpening(valladolid, point, 98)).toBe(false)
})
