import type { AnalysisManifest } from './use-analysis-result'
import type { MovementGroup } from './movement-breakdown'
import type { TrackRow } from './movement-series'

// The worker already publishes these values for the entire analysed recording.
// Older publications include the gap estimate in distance_m.
export function matchLoad(metric: AnalysisManifest['performance'][string]): Load {
  const seconds = metric?.average_coverage_s ?? 0
  const distance =
    metric?.observed_distance_m ??
    (Number.isFinite(metric?.distance_m)
      ? Math.max(0, metric.distance_m - (metric.inferred_distance_m ?? 0))
      : null)
  return {
    seconds,
    distance,
    peak: metric?.max_speed_kmh ?? null,
    average: metric?.average_speed_kmh ?? null,
  }
}
export type Load = { seconds: number; distance: number | null; peak: number | null; average: number | null }
export const missingLoad: Load = { seconds: 0, distance: null, peak: null, average: null }
export const loadDistance = (meters: number | null) => (meters == null ? '—' : (meters / 1000).toFixed(2))
export const loadPeak = (speed: number | null) => (speed == null ? '—' : speed.toFixed(1))

type Position = { time: number; x: number; y: number; segment: number }
type Step = {
  time: number
  from: number
  anchor: number
  distance: number
  peakFrom: number
  peak: number | null
}
type Windows = MovementGroup['windows']

// Mirror lab-vision-worker/engine/stabilize.py on the already stabilised viewer
// coordinates. Keep the anchor and rolling history across minute files.
export function createLoadTrack(key: string) {
  const steps: Step[] = []
  const history: Position[] = []
  let anchor: Position | undefined
  const cache = new WeakMap<Windows, Load>()
  function append(rows: TrackRow[]) {
    for (const row of rows) {
      const p = row.players[key],
        xy = p?.court_m,
        t = row.source_s
      if (
        !row.overlay_visible ||
        row.segment_id == null ||
        p?.position_source !== 'observed' ||
        xy?.length !== 2 ||
        !xy.every(Number.isFinite)
      ) {
        history.length = 0
        anchor = undefined
        continue
      }
      const current = { time: t, x: xy[0], y: xy[1], segment: row.segment_id }
      const previous = history.at(-1)
      if (
        !previous ||
        !anchor ||
        previous.segment !== row.segment_id ||
        t <= previous.time ||
        t - previous.time > 0.151
      ) {
        history.length = 0
        history.push(current)
        anchor = current
        continue
      }
      const delta = (a: Position) => Math.hypot(current.x - a.x, current.y - a.y)
      const step: Step = {
        time: t,
        from: previous.time,
        anchor: anchor.time,
        distance: 0,
        peakFrom: t,
        peak: null,
      }
      const elapsed = t - anchor.time
      if (elapsed >= 0.499) {
        const meters = delta(anchor)
        if (meters > 0.12) {
          if (meters / elapsed <= 9) step.distance = meters
          anchor = current
        }
      }
      if (history.length === 10) {
        const first = history.shift()!,
          duration = t - first.time
        if (duration >= 0.99 && duration <= 1.01) {
          const speed = (delta(first) / duration) * 3.6
          if (speed <= 32.4) {
            step.peak = speed
            step.peakFrom = first.time
          }
        }
      }
      history.push(current)
      steps.push(step)
    }
  }
  // movementGroups supplies sorted, merged windows. Admit only complete steps
  // and rolling peaks contained in the selected rally, never crossing a cut.
  function select(windows: Windows): Load {
    const cached = cache.get(windows)
    if (cached) return cached
    let seconds = 0,
      distance = 0,
      peak: number | null = null
    for (const w of windows) {
      let lo = 0,
        hi = steps.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (steps[mid].time < w.start) lo = mid + 1
        else hi = mid
      }
      for (let i = lo; i < steps.length && steps[i].time <= w.end + 0.0001; i++) {
        const step = steps[i]
        if (step.from < w.start - 0.0001) continue
        seconds += step.time - step.from
        if (step.anchor >= w.start - 0.0001) distance += step.distance
        if (step.peak !== null && step.peakFrom >= w.start - 0.0001) peak = Math.max(peak ?? 0, step.peak)
      }
    }
    const value = {
      seconds,
      distance: seconds ? distance : null,
      peak,
      average: seconds ? (distance / seconds) * 3.6 : null,
    }
    cache.set(windows, value)
    return value
  }
  return { append, select }
}
export type LoadTracks = Record<string, ReturnType<typeof createLoadTrack>>
