import { expect, it } from 'vitest'
import { continuation, hiddenOpening, untimedFault } from '../reviewed-continuation.mjs'

const asu = {
  version: '1.4', purpose: 'first-report', fullCoverage: false, points: Array(81),
  matchId: 'bc096b8b-9080-43b4-9c72-2787ea1a279f',
  source: { sha256: '07fd1d6a413fba41b7c9344a7e5242328cbee5678be5fdbe65e68ce56a621dd7' },
  officeReview: { blind: '7c164a3968e30849cb50e25bf03d629ab2626d954561ff47741f3a55f1289061', partial: [30] },
}
const val = { ...asu, points: Array(208), matchId: '4884d02a-7881-43f9-b3c5-258eb41ff1b2',
  source: { sha256: '353b01369dee70731f820f8b5c12dc28a4432874634db5f053e93a9d5c4b02f3' },
  officeReview: { blind: '59b68d74745208e67f3a15418a2b3e26c3658d9a97709a0113cc8dd855e4c519', partial: [21, 47, 134, 151] },
}
const volley = { server: 0, reviewed: true, incomplete: true, start: 1211.04, end: 1213.04,
  ending: { checked: true }, missingOpening: 'Replay hides both opening strikes',
  contacts: [{ shot: 'volley', t: 1211.04, player: 0 }, { shot: 'wall', t: 1212.4, player: 2 }],
}
it('requires the exact visible start and preserves full-length lineage', () => {
  expect(continuation(asu)).toBeUndefined()
  expect(hiddenOpening(asu, volley, 30)).toBe(true)
  for (const edit of [{ start: 1210 }, { end: 1214 }, { unresolved: true }, { server: 1 }, { incomplete: false },
    { opening: { servePlacement: 'wide' } }, { lets: [1209] }, { contacts: volley.contacts.slice(1) }])
    expect(hiddenOpening(asu, { ...volley, ...edit }, 30)).toBe(false)
  expect(hiddenOpening({ ...asu, source: val.source }, volley, 30)).toBe(false)
  expect(hiddenOpening(asu, volley, 31)).toBe(false)
})
it('retains the Valencia let without imputing a serve', () => {
  const p = { ...volley, server: 3, start: 5882.46, end: 5898.24, lets: [5882.46],
    contacts: [{ player: 1, t: 5893.19, shot: 'return' }, ...volley.contacts, ...volley.contacts] }
  expect(hiddenOpening(val, p, 151)).toBe(true)
  expect(hiddenOpening(val, { ...p, lets: [] }, 151)).toBe(false)
  expect(hiddenOpening(val, { ...p, lets: [5882.46, 5883] }, 151)).toBe(false)
  expect(hiddenOpening(val, { ...p, opening: { serveDepth: 'deep' } }, 151)).toBe(false)
})
it('only recognizes a verified repeat on the matching recording', () => {
  const p = { start: 1249.66, server: 3, incomplete: true, hiddenFirstFault: 'hidden strike',
    contacts: [{ shot: 'serve', t: 1249.66 }] }
  expect(untimedFault(val, p, 21)).toBe(true)
  expect(untimedFault(asu, p, 21)).toBe(false)
  expect(untimedFault(val, { ...p, firstFault: 1240 }, 21)).toBe(false)
  expect(untimedFault(val, p, 134)).toBe(false)
})
