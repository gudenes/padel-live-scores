import type { TimelinePoint } from '@/lib/scouting/tracking'
import type { Clip } from './catalog'
export type Camera = {
  first: number
  finish: number
  serve: number
  center: number[]
  gap: number
  before: string
  after: string
}
export type Assets = Camera & { bytes: number; mask: string }
export type Edit = { from: number; to: number; wide: boolean; score: boolean; audio: boolean }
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
export function bounds(data: Camera, clip: Clip) {
  const low = data.serve - fps,
    high = data.first + data.center.length,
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
export function preset(data: Camera, clip: Clip, mode: string) {
  const { low, high, hit } = bounds(data, clip)
  const from = mode === 'Full rally' ? low : Math.max(low, hit - (mode === 'Build-up' ? 210 : 81))
  const to = mode === 'Full rally' || clip.outcome !== 'live' ? high : Math.min(high, hit + 63)
  return { from, to }
}
export const showResult = (data: Camera, frame: number) => frame >= data.finish + 5
