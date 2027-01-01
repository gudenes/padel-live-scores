import { expect, it } from 'vitest'
import { archivedReviewWindows, recordingCoverage, minuteClock } from '../coverage-detail'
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

it('displays 13 of 53 checked minutes only for the verified Asunción SF receipt', () => {
  const receipt = '96dbb505e7f14f901d56b33ff23bb60ac5e7bb5d5799cbb80677974fe46fedd4'
  const windows = Array.from({length: 6}, (_, i) => ({
    start: 600 * i, end: Math.min(600 * (i + 1), 3180), checked: true,
    ...(i > 0 && i < 5 ? {gap:true} : {}),
  }))
  const mapped = archivedReviewWindows(receipt, windows)
  expect(recordingCoverage(mapped,3180,false)).toEqual({seconds:780,duration:3180,flagged:4})
  expect(archivedReviewWindows('other', windows)).toBe(windows)
  expect(recordingCoverage(windows,3180,false)?.seconds).toBe(0)
  const uncertain = [{...windows[0], checked:false}, {...windows[1], gap:undefined}, {...windows[5], gap:true}]
  expect(archivedReviewWindows(receipt, uncertain)).toEqual(uncertain)
})
