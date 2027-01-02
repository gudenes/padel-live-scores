import { expect, it } from 'vitest'
import { summarizeLibrary } from '../library-stats'
import { metricValue } from '../LibraryTotals'

it('counts two recordings once for match time and twice for media volume', () => {
  const { total, months } = summarizeLibrary(
    [
      { duration: '01:04', month: '2026-03' },
      { duration: null, month: null },
      { duration: '00:00', month: '2026-02' },
    ],
    [
      {
        month: '2026-03',
        files: 2,
        recordings: 2,
        seconds: 8156,
        sized: 2,
        bytes: 421154818615,
        videoMatches: 1,
      },
    ],
  )
  expect(total).toMatchObject({ matches: 3, timed: 1, minutes: 64, files: 2, videoMatches: 1 })
  expect(months.map((m) => m.month)).toEqual(['2026-02', '2026-03', null])
  expect(metricValue(total, 'minutes')).toBe('1h 04m')
  expect(metricValue(total, 'seconds')).toBe('2h 16m')
  expect(metricValue(total, 'bytes')).toBe('421.2 GB')
  expect(metricValue(months[2], 'minutes')).toBe('—')
})

it('preserves total hours beyond one day and does not invent missing measurements', () => {
  const { total } = summarizeLibrary(
    Array.from({ length: 50 }, () => ({ month: '2026-03', duration: '03:00' })),
    [],
  )
  expect(metricValue(total, 'minutes')).toBe('150h 00m')
  expect(metricValue(total, 'seconds')).toBe('—')
  expect(metricValue(total, 'bytes')).toBe('—')
})
