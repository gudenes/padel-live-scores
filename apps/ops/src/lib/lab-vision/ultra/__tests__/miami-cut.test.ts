import { expect, it } from 'vitest'
import { broadcastGap, hiddenOpening, matchesContinuationOrder, reviewedOpportunities } from '../reviewed-continuation.mjs'

const source = { sha256: '2e5f1a0530a3294968371455d43979f5e9b877e967afd3854d74cf3aa93dd746' }
const matchId = '7a8a5521-ed78-4418-8ad6-5f98c2b071c0'
const marker = {
  after: 62, cut: [72179,72180], before: [5,5,30,15], afterScore: [6,5,0,0], missing: [2],
  alternateSHA256: '2a66add3aacc765657690dd5e847e3884296ae7597e3cd10d789318ff51fcff9',
}
const points = Array.from({length:138}, (_,i) => ({
  start:i === 62 ? 2494.6667 : 2510+i, end:i === 61 ? 2386.73 : 2510.5+i, near:'a', winner:'b',
}))
const chart = {
  version:'1.4', purpose:'first-report', rule:'star-point', fullCoverage:false, matchId, source, points,
  windows:[{start:2400,end:3000,gap:true,checked:true}],
  officeReview:{
    agreementPolicy:'core-v2', qualityPolicy:'weighted-v2', resolutionPolicy:'video-v1',
    blind:'f0aa2dea71b7e34c15dc4cd7df826fbaa793f18fc2f8af02f0400592b472fa37',
    partial:[66,83,115,123,129], broadcastGap:marker,
  },
}

it('limits the score change to the original synchronized Miami edit', () => {
  expect(broadcastGap(chart)).toEqual({after:62, maximum:2, time:2406})
  expect(broadcastGap({...chart,officeReview:{}})).toBeNull()
  for (const patch of [{missing:[1]}, {after:63}, {cut:[72179,72181]}, {before:[5,5,40,15]}])
    expect(() => broadcastGap({...chart,officeReview:{...chart.officeReview,broadcastGap:{...marker,...patch}}})).toThrow()
  expect(() => broadcastGap({...chart, source:{sha256:'f'.repeat(64)}})).toThrow()
  expect(() => broadcastGap({...chart, windows:[]})).toThrow()
})
it('counts two unavailable returns and protects the live continuation', () => {
  expect(reviewedOpportunities(chart)).toEqual({serves:[66,83],returns:[66,83]})
  const tail = {matchId,source,points:points.slice(62)}
  expect(matchesContinuationOrder(chart,tail)).toBe(true)
  expect(matchesContinuationOrder(chart,{...tail,points:tail.points.slice(1)})).toBe(false)
  expect(matchesContinuationOrder(chart,{...tail,points:[...tail.points].reverse()})).toBe(false)
  const p = {reviewed:true,incomplete:true,ending:{checked:true},server:2,start:3309.8,end:3320.73,
    missingOpening:'The recording resumes during a volley.',contacts:Array(10).fill({player:2,shot:'volley',t:3309.8})}
  expect(hiddenOpening(chart,p,83)).toBe(true)
  expect(hiddenOpening(chart,{...p,opening:{servePlacement:'wide'}},83)).toBe(false)
  expect(hiddenOpening(chart,{...p,server:1},83)).toBe(false)
})
