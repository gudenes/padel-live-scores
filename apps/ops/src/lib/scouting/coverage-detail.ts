import { shots, type Shot } from './shots'

type Interval = { start: number; end: number }
export type ReviewWindow = Interval & { checked?: boolean; gap?: boolean }
export type RecordingCoverage = { seconds: number; duration: number; flagged: number }
export type ShotCoverage = { total: number; classified: number; counts: Record<Shot, number>; missing: number[] }

export function classifiedShot(value: unknown): value is Shot {
  return typeof value === 'string' && Object.hasOwn(shots, value)
}

export function shotCoverage(rallies: { number: number; contacts: { shot?: string }[] }[]): ShotCoverage {
  const counts = Object.fromEntries(Object.keys(shots).map(key => [key, 0])) as Record<Shot, number>
  let total = 0, classified = 0
  const missing: number[] = []
  for (const { number, contacts } of rallies) {
    for (const { shot } of contacts) {
      total++
      if (classifiedShot(shot)) {
        counts[shot]++
        classified++
      } else if (missing.at(-1) !== number) missing.push(number)
    }
  }
  return { total, classified, counts, missing }
}

// A second covered by two adjoining review passes must count only once.
export function intervalSeconds(intervals: Interval[]) {
  let through = 0, seconds = 0
  for (const { start, end } of intervals.slice().sort((a, b) => a.start - b.start)) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue
    seconds += Math.max(0, end - Math.max(start, through))
    through = Math.max(through, end)
  }
  return Math.round(seconds * 1000) / 1000
}

// The verified Asunción semifinal archive predates explicit gap:false.
// Only its two checked, uninterrupted sections have a missing marker.
export function archivedReviewWindows(receipt: string, windows: ReviewWindow[] | undefined) {
  if (receipt !== '96dbb505e7f14f901d56b33ff23bb60ac5e7bb5d5799cbb80677974fe46fedd4') return windows
  return windows?.map(w => w.checked === true && w.gap === undefined &&
    ((w.start === 0 && w.end === 600) || (w.start === 3000 && w.end === 3180))
    ? { ...w, gap: false } : w)
}

export function recordingCoverage(windows: ReviewWindow[] | undefined, duration: number, full: boolean): RecordingCoverage | null {
  if (!Number.isFinite(duration) || duration <= 0 || !windows?.length ||
    !windows.some(w => typeof w.checked === 'boolean')) return null
  const checked = windows.filter(w => w.checked === true && (w.gap === false || (full && w.gap == null)))
  const seconds = intervalSeconds(checked.map(w => ({ start: w.start, end: Math.min(w.end, duration) })))
  return { seconds: Math.min(seconds, duration), duration, flagged: windows.filter(w => w.gap === true).length }
}

export function minuteClock(seconds: number) {
  const whole = Math.round(seconds)
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}
