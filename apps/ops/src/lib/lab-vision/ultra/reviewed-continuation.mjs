// These blind freezes already contain the later, numbered observations.
// A replay can start on the first *visible* shot, never on a fabricated serve.
const cases = [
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
  return !!match && chart.source?.sha256 === match.delivery && match.point === n && chart.fullCoverage === false &&
    chart.purpose === 'first-report' && p.incomplete === true && p.reviewed === true &&
    !p.unresolved && !p.ending?.unresolved && p.ending?.checked === true &&
    Number.isInteger(p.server) && p.start === match.start && p.contacts?.length >= 2 &&
    (!match.numbered || (p.contacts.length === 8 && p.contacts[0].shot === 'volley' &&
      p.contacts[0].player === 2 && p.end === 1375.93 && p.observationNumber === n)) &&
    p.start === p.contacts[0].t && !p.opening && p.firstFault == null && !p.lets?.length &&
    Array.isArray(chart.officeReview.partial) && chart.officeReview.partial.includes(n) &&
    p.contacts.every(t => !['serve', 'return'].includes(t.shot) && t.returnType == null) &&
    typeof p.missingOpening === 'string' && p.missingOpening.trim().length >= 20
}

// México's archive numbers every observation individually, without a firstOrdinal.
// Verify the original and the reviewed copy in place, without sorting or renumbering.
export function matchesContinuationOrder(chart, tail) {
  const match = continuation(chart)
  if (!match || !Array.isArray(tail?.points) || tail.points.length !== match.total - match.prefix) return false
  if (!match.numbered) return tail.firstOrdinal === match.point
  if (Object.hasOwn(tail, 'firstOrdinal')) return false
  for (let i = 0; i < tail.points.length; i++) {
    const n = match.point + i
    if (tail.points[i]?.observationNumber !== n || chart.points[n - 1]?.observationNumber !== n) return false
  }
  return true
}
