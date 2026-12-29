import { expect, it } from 'vitest'
import { recordingCoverage, minuteClock } from '../coverage-detail'
import { reviewedReleases, reviewedWindow } from '../reviewed-releases'

const r16 = reviewedReleases.find(r => r.match === '0d298c57-6016-40f0-9ba3-25c766d8273e')!
const r32 = reviewedReleases.find(r => r.match === '15cb140c-58a4-4285-b8a4-cbc1f7318734')!

it('counts six checked windows in R16 without crediting its four interrupted windows', () => {
  const duration = 5850.033008
  const windows = Array.from({ length: 10 }, (_, i) => ({
    start: 600 * i, end: Math.min(600 * (i + 1), duration), checked: true,
  }))
  const mapped = windows.map((w, i) => reviewedWindow(w, [1,6,7,8].includes(i), r16))
  const coverage = recordingCoverage(mapped, duration, false)!
  expect(coverage.flagged).toBe(4)
  expect(minuteClock(coverage.seconds)).toBe('57:30')
  expect(minuteClock(coverage.duration)).toBe('97:30')
  expect(windows.every(w => !('gap' in w))).toBe(true)
})

it('preserves explicit gaps, unchecked and unrelated windows', () => {
  const w = { start: 0, end: 600, checked: true }
  expect(reviewedWindow(w, false, r32)).toBe(w)
  expect(reviewedWindow(w, true, r16)).toMatchObject({gap:true})
  expect(reviewedWindow({...w, gap:true}, false, r16)).toMatchObject({gap:true})
  expect(reviewedWindow({...w, checked:false}, false, r16)).not.toHaveProperty('gap')
  expect(reviewedWindow({...w, start:600}, false, r16)).not.toHaveProperty('gap')
})
