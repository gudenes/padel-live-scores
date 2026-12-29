import type { VideoState } from '../../../../../../extensions/scouting-video-overlay/server-model.mjs'
export function compile(input: unknown): {
  scoreCheckpoints?: Array<{
    before: { phase: string; sets: unknown[] }
    after: { phase: string; sets: unknown[] }
  }>
  ready: boolean
  score: {phase:string}
  document: VideoState
  review: unknown[]
  checks: Array<{point: number; candidate: number; decision: 'credited' | 'declined' | 'unreviewed'}>
  sets: { a: number; b: number }[]
  ledger: unknown[]
  attempts: unknown[]
}
