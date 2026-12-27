import { expect, it } from 'vitest'
import { intervalSeconds, minuteClock, recordingCoverage, shotCoverage } from '../coverage-detail'
import { shots } from '../shots'

it('counts all 18 classes, including serves and returns, and keeps unknown shots in the denominator', () => {
  const values = shotCoverage([
    { number: 1, contacts: Object.keys(shots).map(shot => ({ shot })) },
    { number: 2, contacts: [{ shot: 'lob' }, {}, { shot: 'unknown' }, { shot: 'toString' }] },
    { number: 3, contacts: [] },
  ])
  expect(values).toMatchObject({ total: 22, classified: 19, missing: [2], counts: { serve: 1, return: 1, lob: 2, other: 1 } })
  expect(Object.values(values.counts).reduce((a, b) => a + b, 0)).toBe(values.classified)
})

it('counts reviewed seconds once, clips endpoints and leaves unchecked and gap windows out', () => {
  expect(recordingCoverage([
    { start: 30, end: 70, checked: true, gap: false },
    { start: 0, end: 50, checked: true, gap: false },
    { start: 70, end: 80, checked: true, gap: true },
    { start: 80, end: 90, checked: false, gap: false },
    { start: 90, end: 130, checked: true, gap: false },
  ], 120, false)).toEqual({ seconds: 100, duration: 120, flagged: 1 })
  expect(intervalSeconds([{ start: 1, end: 10 }, { start: 1.5, end: 2 }, { start: 7, end: 14 }])).toBe(13)
  expect(minuteClock(3696)).toBe('61:36')
  expect(minuteClock(1137.05)).toBe('18:57')
})

it('leaves missing time evidence unavailable instead of treating a full-match flag as elapsed time', () => {
  expect(recordingCoverage(undefined, 60, true)).toBeNull()
  expect(recordingCoverage([{ start: 0, end: 60 }], 60, true)).toBeNull()
  expect(recordingCoverage([{ start: 0, end: 60, checked: true }], 60, true)?.seconds).toBe(60)
  expect(recordingCoverage([{ start: 0, end: 60, checked: true }], 60, false)?.seconds).toBe(0)
})
