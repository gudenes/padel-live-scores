import type { outro } from './reel-follow'
import type { MatchInfo } from './reel-brand'
import type { Quiz } from './reel-quiz'
import type { Hit } from './reel-tactics'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import type { Clip } from './catalog'
export type Camera = {
  first: number
  finish: number
  endingLimit?: number
  serve: number
  center: number[]
  gap: number
  before: string
  after: string
}
export type CameraPath = Pick<Camera, 'first' | 'finish' | 'center' | 'gap'>
type Timing = Pick<Camera, 'first' | 'finish' | 'serve' | 'endingLimit'>
export type Assets = { bytes: number; reviewModel?: string | null } & (
  | (Camera & { fullCourtOnly?: false; mask: string })
  // Legacy flag means the separate scoreboard package is absent.
  | (Timing & { fullCourtOnly: true; labVision?: CameraPath; trackingUnavailable?: boolean })
)
export type Framing = 'follow' | 'wider' | 'full'
export function needsVideoScan(data: Assets, framing: Framing) {
  return framing !== 'full' && !!data.fullCourtOnly && !data.labVision && !data.trackingUnavailable
}
export type Edit = {
  from: number
  to: number
  framing: Framing
  camera?: CameraPath
  header: 'tournament' | 'scoreboard' | 'off'
  event?: MatchInfo
  audio: boolean
  sequence?: Hit[]
  quiz?: Quiz
  outro?: ReturnType<typeof outro>
}
export const fps = 30
export function verifiedCamera(
  data: Camera & { check: unknown; point: number; rally: string },
  point: TimelinePoint,
) {
  const proof = [point.before, point.after].map((s) => [
    s.sets.map((u) => [u.a, u.b]),
    [s.currentGame.a, s.currentGame.b],
    s.servingTeam,
    s.phase,
  ])
  return (
    data.rally === point.id &&
    data.point === point.number &&
    JSON.stringify(data.check) === JSON.stringify(proof) &&
    Number.isInteger(data.first) &&
    data.first >= 0 &&
    Number.isInteger(data.serve) &&
    data.serve >= data.first + fps &&
    Number.isInteger(data.finish) &&
    data.finish > data.serve &&
    data.finish + 45 === data.first + data.center.length &&
    data.center.every((x) => Number.isFinite(x) && x >= 0 && x <= 1920)
  )
}
// The stored path ends 45 frames after the point. Keep that calibration
// intact and calculate a separate limit for real follow-through footage.
export const defaultEnding = 3 * fps
export function endingLimit(finish: number, duration: number, nextStart?: number) {
  if (!Number.isFinite(duration) || duration <= 0) return 45
  const stop = Math.floor(Math.min(duration, nextStart == null ? duration : nextStart - .5) * fps)
  return Math.max(0, Math.min(4 * fps, stop - finish))
}
export function cameraCenter(data: CameraPath, frame: number, to: number) {
  const x = data.center[Math.max(0, Math.min(data.center.length - 1, frame - data.first))]
  if (to <= data.finish + 45 || frame <= data.finish + 9) return x
  // After the winner the last tracked ball can be outside the court. Ease back
  // toward the center for the reaction rather than holding on an empty corner.
  const t = Math.min(1, (frame - data.finish - 9) / (2 * fps))
  return x + (960 - x) * t * t * (3 - 2 * t)
}
export function bounds(data: Timing, clip: Clip) {
  const low = Math.max(0, data.serve - fps),
    high = data.finish + (data.endingLimit ?? 45),
    hit = Math.round(clip.time * fps)
  if (
    hit < low ||
    hit >= high ||
    Math.abs(data.finish - clip.point.end * fps) > 1 ||
    Math.abs(data.first + fps - clip.point.start * fps) > 1
  )
    throw Error('This camera path no longer matches the shot.')
  return { low, high, hit }
}
export function preset(data: Timing, clip: Clip, mode: string, ending = defaultEnding) {
  const { low, high, hit } = bounds(data, clip)
  const from = mode === 'Full rally' ? low : Math.max(low, hit - (mode === 'Build-up' ? 210 : 81))
  const limit = Math.min(high, data.finish + ending)
  const to = mode === 'Full rally' || clip.outcome !== 'live' ? limit : Math.min(limit, hit + 63)
  return { from, to }
}
export const showResult = (data: Timing, frame: number) => frame >= data.finish + 5

// Timeline positions include the quiz pause and the optional end card.
// Both use an existing source frame, never footage from the next point.
export function outroFrames(edit: Edit) {
  return (edit.outro?.duration ?? 0) * fps
}
export function footageEnd(edit: Edit) {
  return edit.to + (edit.quiz?.hold ?? 0)
}
export function reelEnd(edit: Edit) {
  return footageEnd(edit) + outroFrames(edit)
}
