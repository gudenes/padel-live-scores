import { expect, it } from 'vitest'
import { averageQuality } from '../quality-scores'

it('weights each unique scored match once and ignores missing or unavailable reviews', () => {
  expect(averageQuality(['a', 'a', 'b', 'missing', 'c'], { a: 94, b: 89, c: null })).toEqual({
    count: 2,
    average: 91.5,
  })
  expect(averageQuality(['c'], { c: null })).toEqual({ count: 0, average: null })
  expect(averageQuality(['a', 'b'], { a: 0, b: 100 })).toEqual({ count: 2, average: 50 })
})
