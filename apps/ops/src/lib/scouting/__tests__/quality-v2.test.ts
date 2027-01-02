import { expect, it } from 'vitest'
import { originalReceiptQuality, priorCoreQuality, qualitySummary } from '../data-quality'
import { ultraCoverage } from '../ultra-coverage'

function evaluate(override = {}, obscured = true) {
  const point = {
    start: 0, end: 9, winner: 'a', outcome: 'winner', incomplete: true,
    contacts: ['serve', 'return', 'volley'].map((shot, t) => ({ t, shot, player: t, side: 'backhand' })),
    ...override,
  }
  const chart = { points: [point], fullCoverage: false, windows: [{start: 0, end: 10, checked: true, gap: true}], source: {duration: 10} }
  const snapshot = structuredClone(chart)
  const coverage = ultraCoverage(chart, [1], {accepted: [1], obscuredServes: obscured ? [1] : []})
  expect(chart).toEqual(snapshot)
  const sample = ['Winning pair','Ending type'].map(label => ({label,known:1,total:1}))
  const review = {source: 'ultra14' as const, coverage, sample, video:true,tracking:true}
  const fields = {points:1,rows:coverage.rows}
  return {coverage, summary:qualitySummary(fields, review), before:priorCoreQuality(fields, review), original:originalReceiptQuality(fields, review)}
}

it('keeps strict and historical counts, excluding the placeholder from supported shots', () => {
  const {coverage,summary,before,original} = evaluate()
  expect(summary.complete).toBe(0)
  expect(summary.clean).toBeCloseTo(200/3)
  expect(coverage.review?.credits).toEqual([{number:1,kind:'serve',supported:2}])
  expect(before.clean).toBe(0)
  expect(original.clean).toBe(0)
  expect(summary.fields).toBe(before.fields)
  expect(summary.agreement).toBe(before.agreement)
  expect(summary.score).toBe(Math.floor((200/3 + summary.fields! + 100)/3))
})

it('counts the live second serve when only the first fault was hidden', () => {
  expect(evaluate({firstFaultTimeMissing:true},false).summary.clean).toBe(75)
  const contacts = [{t:1,shot:'return',player:2}]
  expect(evaluate({missingOpening:'Serve hidden', contacts},false).summary.clean).toBe(50)
  expect(evaluate({contacts},false).summary.clean).toBe(0)
})

it('retains the gap penalty for other omissions, uncertain attempts and replay time', () => {
  for (const extra of [{missingExchanges:[{}]}, {firstFaultTimeMissing:true}, {attemptReview:{status:'unresolved'}},
    {ending:{unresolved:true}}, {contacts:[{shot:'serve',t:0,player:0},{shot:'return',t:1,player:2,replayOnly:true}]},
    {contacts:[{shot:'serve',t:0,player:0},{shot:'volley',t:1,player:2}]}]) {
    expect(evaluate(extra).summary.clean).toBe(0)
  }
  expect(evaluate({end:11}).summary.score).toBeNull()
})
