import { expect, it } from 'vitest'
import { broadcastGap, checkVisiblePrefix } from '../reviewed-continuation.mjs'
import { ultraCoverage } from '../../../scouting/ultra-coverage'
import { qualitySummary } from '../../../scouting/data-quality'

const snapshot = () => ({
  version: '1.4', purpose: 'first-report', rule: 'star-point', fullCoverage: false,
  matchId: '2cfc7a0b-520b-4ef3-9457-110f2abf3a01',
  source: { duration: 5033.766667, sha256: '48ed9be0d27e15b71138a1ec87a9e19dac3184bae762d6e0b95904d10760f71f' },
  windows: [{start: 0, end: 5033.766667, gap: true, checked: true}],
  officeReview: {
    blind: 'f32f0d58aa34a9e7bba5a81d1f30fcd803ff9f9cbe7b03a375352d1d224ababc',
    agreementPolicy: 'core-v2',
    broadcastGap: { after: 124, cut: [137581,137582], before: [4,3,40,30], afterScore: [5,3,15,0], missing: [2,4,6,7],
      alternateSHA256: '35ca32cfbbdc096659ef9eef00f9dfd891031653d6a74c3bf9ada1bce109126b' },
  },
  points: Array.from({length: 129}, (_, i) => {
    const start = i < 124 ? i * 37 : 4587.27 + (i - 124) * 20
    return {start, end: i === 123 ? 4569.47 : start + 2, winner: 'a', outcome: 'winner',
      incomplete: [16,75,84,95,100,107,111].includes(i+1),
      contacts: [{player: 0, t: start, shot: 'return', side: 'backhand'}]}
  }),
})

it('preserves the recorded denominator and charges the largest possible gap to coverage', () => {
  const x = snapshot()
  expect(broadcastGap(x)).toEqual({after: 124, maximum: 7, time: 4586.066667})
  const c = ultraCoverage(x, [])
  expect(c.total).toBe(129)
  expect(c.rows[0]).toMatchObject({known: 129, total: 136, missing: []})
  expect(c.rows[1].total).toBe(129)
  expect(c.review?.completePoints).toBe(122)
  const sample = ['Winning pair','Ending type'].map(label => ({label, known: 22, total: 22}))
  const result = qualitySummary({points: 129, rows: c.rows}, {source: 'ultra14', coverage: c, sample, video: true, tracking: true})
  expect(result.clean).toBeCloseTo(12200 / 136)
  expect(checkVisiblePrefix(x, {points: x.points.slice(0,124)})).toBe(false)
})
it('rejects altered evidence, missing boundaries and attempts to reuse a signed cut', () => {
  for (const change of [
    (x: ReturnType<typeof snapshot>) => { x.officeReview.broadcastGap.missing.pop() },
    (x: ReturnType<typeof snapshot>) => { x.officeReview.broadcastGap.afterScore[2] = 30 },
    (x: ReturnType<typeof snapshot>) => { x.matchId = 'different' },
    (x: ReturnType<typeof snapshot>) => { x.source.sha256 = 'a'.repeat(64) },
    (x: ReturnType<typeof snapshot>) => { x.windows[0].checked = false },
    (x: ReturnType<typeof snapshot>) => { x.points[124].start = 4585 },
    (x: ReturnType<typeof snapshot>) => { x.rule = 'advantage' },
    (x: ReturnType<typeof snapshot>) => { x.fullCoverage = true },
  ]) {
    const x = snapshot()
    change(x)
    expect(() => broadcastGap(x)).toThrow('Unverified broadcast')
  }
  expect(broadcastGap({})).toBeNull()
})
