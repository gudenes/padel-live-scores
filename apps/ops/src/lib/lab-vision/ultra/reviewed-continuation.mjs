// These two blind freezes already contain the later, numbered observations.
// A replay can start on the first *visible* shot, never on a fabricated serve.
const cases = [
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
    p.start === p.contacts[0].t && !p.opening && p.firstFault == null && !p.lets?.length &&
    Array.isArray(chart.officeReview.partial) && chart.officeReview.partial.includes(n) &&
    p.contacts.every(t => !['serve', 'return'].includes(t.shot) && t.returnType == null) &&
    typeof p.missingOpening === 'string' && p.missingOpening.trim().length >= 20
}
