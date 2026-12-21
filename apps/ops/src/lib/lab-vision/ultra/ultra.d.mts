import type { VideoState } from '../../../../../../extensions/scouting-video-overlay/server-model.mjs'
export function compile(input: unknown): {
  ready: boolean
  document: VideoState
  review: unknown[]
  sets: { a: number; b: number }[]
  ledger: unknown[]
  attempts: unknown[]
}
