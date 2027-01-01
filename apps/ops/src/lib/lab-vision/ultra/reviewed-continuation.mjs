// These blind freezes already contain the later, numbered observations.
// A replay can start on the first *visible* shot, never on a fabricated serve.
const cases = [
  {
    id: '1e614ac6-d451-4223-8962-ad455069527c',
    blind: '8c11c88576c2c94b86984f90a323fa633494dea7115d86d7a2c84466451b89bf',
    source: 'b0bada0bc744b1524590967871bb7ed2913ada56cae37aada4a965212674a155',
    delivery: 'b0bada0bc744b1524590967871bb7ed2913ada56cae37aada4a965212674a155',
    prefix: 24, total: 115, point: 25, linked: true,
    // Server slots come from observed service turns in the same game.
    gaps: [
      { n: 25, server: 1, player: 3, shot: 'return', start: 925.066667 },
      { n: 39, server: 0, player: 3, shot: 'return', start: 1425.433333 },
      { n: 51, server: 3, player: 0, shot: 'return', start: 1979.5 },
      { n: 54, server: 3, player: 1, shot: 'return', start: 2048.566667 },
      { n: 60, server: 1, player: 2, shot: 'return', start: 2351.266667 },
      { n: 68, server: 0, player: 2, shot: 'return', start: 2632.2 },
      { n: 70, server: 0, player: 2, shot: 'groundstroke', start: 2697.966667 },
      { n: 73, server: 2, player: 0, shot: 'groundstroke', start: 2895.7 },
      { n: 79, server: 1, player: 3, shot: 'groundstroke', start: 3082.733333 },
      { n: 109, server: 3, player: 0, shot: 'return', start: 4070.433333 },
    ],
  },
  {
    id: '6c2ac81b-e7cf-4f18-b162-3b4680b2d907',
    blind: 'ef70c436adf2f497b6647e22d758612fb741e93a8af35c261072a950aa27075f',
    source: '35670c5955f8366314feaaeb2b8ac21ecc8926994a382e363e2af2d62baaf329',
    delivery: '35670c5955f8366314feaaeb2b8ac21ecc8926994a382e363e2af2d62baaf329',
    prefix: 80, total: 179, point: 81, embedded: true,
    gaps: [
      { n: 81, server: 3, player: 3, shot: 'volley', start: 3187.08, count: 8, end: 3195.52 },
      { n: 155, server: 1, player: 2, shot: 'groundstroke', start: 5851.60, count: 7, end: 5860.84 },
    ],
  },
  {
    id: 'ff4418e6-adac-48b4-bcbd-336771f16f7f',
    blind: '2ddc002abf5b430368e138e9861d0a729a4ec266b2fae5bbf8ee9850a41fe5f6',
    source: 'c8257c10e887d5cfbf668dc3bb4002679d6a2bf57ff1713d8e96d51ef0fe245d',
    delivery: 'c8257c10e887d5cfbf668dc3bb4002679d6a2bf57ff1713d8e96d51ef0fe245d',
    prefix: 33, total: 145, point: 34, start: 1365.93,
    numbered: true,
  },
  {
    "id": "4e53d443-0230-4039-9629-19e35de67ee0",
    "blind": "f55f1a80fe0df2da79ca2d17940c1d9b85b6580a333a4a158635babd34ed860f",
    "source": "023deb9b1cb7c93fa1db26ee96c379f2b042fe028418588c79c7f5adcfdf658f",
    "prefix": 47,
    "total": 109,
    "point": 48,
    "start": 1786.17,
    "delivery": "dd2de524cadc79c637e10c24a8f601cc37922216498bd03074c7c8223d035b28"
  },
  {
    "id": "9738990e-888d-497b-a3b3-e5cd873b67fe",
    "blind": "c5ae810aec17011caa1d4d061b69270850b8bff9170440305c407df93bb39f63",
    "source": "6cefd06e0c2266dcc63750320ca368b5ac3f60bf53321cfd998ebd856b5a40f0",
    "prefix": 93,
    "total": 118,
    "point": 94,
    "start": 3534.8333,
    "delivery": "6cefd06e0c2266dcc63750320ca368b5ac3f60bf53321cfd998ebd856b5a40f0"
  }
]

export function continuation(chart) {
  return cases.find(c => chart.version === '1.4' && chart.matchId === c.id &&
    chart.officeReview?.blind === c.blind && chart.points.length === c.total)
}
export function hiddenOpening(chart, p, n) {
  const match = continuation(chart)
  const gap = match?.gaps?.find(g => g.n === n)
  if (!match || (match.gaps ? !gap : match.point !== n)) return false
  const first = p.contacts?.[0]
  if (!first || (gap && (gap.server !== p.server || gap.player !== first.player || gap.shot !== first.shot ||
    (gap.count && (p.contacts.length !== gap.count || p.end !== gap.end))))) return false
  const reply = gap?.shot === 'return'
  if (p.opening && (!reply || !Object.keys(p.opening).every(k =>
    ['returnSide', 'returnType', 'returnDirection', 'returnTechnique'].includes(k)))) return false
  return chart.source?.sha256 === match.delivery && chart.fullCoverage === false &&
    chart.purpose === 'first-report' && p.incomplete === true && p.reviewed === true &&
    !p.unresolved && !p.ending?.unresolved && p.ending?.checked === true &&
    Number.isInteger(p.server) && p.start === (gap?.start ?? match.start) && p.contacts?.length >= 2 &&
    (!match.numbered || (p.contacts.length === 8 && p.contacts[0].shot === 'volley' &&
      p.contacts[0].player === 2 && p.end === 1375.93 && p.observationNumber === n)) &&
    p.start === p.contacts[0].t && p.firstFault == null && !p.lets?.length &&
    Array.isArray(chart.officeReview.partial) && chart.officeReview.partial.includes(n) &&
    p.contacts.slice(reply ? 1 : 0).every(t => !['serve', 'return'].includes(t.shot) && t.returnType == null) &&
    typeof p.missingOpening === 'string' && p.missingOpening.trim().length >= 20
}

// México's archive numbers every observation individually, without a firstOrdinal.
// Verify the original and the reviewed copy in place, without sorting or renumbering.
export function matchesContinuationOrder(chart, tail) {
  const match = continuation(chart)
  if (!match || !Array.isArray(tail?.points) || tail.points.length !== match.total - match.prefix) return false
  if (match.linked) return tail.firstPoint === match.point && tail.lastPoint === match.total
  if (!match.numbered) return tail.firstOrdinal === match.point
  if (Object.hasOwn(tail, 'firstOrdinal')) return false
  for (let i = 0; i < tail.points.length; i++) {
    const n = match.point + i
    if (tail.points[i]?.observationNumber !== n || chart.points[n - 1]?.observationNumber !== n) return false
  }
  return true
}
