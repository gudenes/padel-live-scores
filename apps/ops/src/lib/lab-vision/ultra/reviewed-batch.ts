import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { qualitySummary } from '@/lib/scouting/data-quality'
import { ultraCoverage } from '@/lib/scouting/ultra-coverage'
import { sampleRows } from '@/lib/scouting/sample-rows'
import pins from './reviewed-batch.json'
import type { compile } from './ultra.mjs'

type Pin = (typeof pins)[keyof typeof pins]
type Chart = Parameters<typeof ultraCoverage>[0] & {
  version: string
  purpose: string
  matchId: string
  officeReview: { blind: string; reviewed: string; history: string; held: number[]; partial: number[]; obscured: number[] }
  source: { sha256: string; duration: number; processedVideoId?: string }
  videoSetup: { size: number; includeBallTracking: boolean }
  delivery: { jobId: string; local?: unknown; parent?: unknown; independent?: unknown; supplementalBall?: unknown }
}
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest('hex')
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Reviewed match evidence changed. Recheck the approved version, source and recording gaps.')
}

// These are reviewed first deliveries derived from immutable scouts. Only the
// media association may be filled in later, by the existing verified job flow.
export function reviewedBatch(c: Chart, replay?: ReturnType<typeof compile>) {
  const { videoSetup, delivery, ...fixed } = c
  const { processedVideoId: video, ...source } = c.source
  const pin: Pin | undefined = Object.hasOwn(pins, c.matchId) ? pins[c.matchId as keyof typeof pins] : undefined
  check(pin && c.version === '1.4' && c.purpose === 'first-report' && c.fullCoverage === false)
  check(sha(JSON.stringify({ ...fixed, source })) === pin.content)
  check(video && videoSetup.size === pin.bytes && videoSetup.includeBallTracking === true &&
    delivery.jobId === pin.job && delivery.local && delivery.independent === undefined &&
    delivery.supplementalBall === undefined && same(delivery.parent ?? null, pin.parent) &&
    source.sha256 === pin.source && c.points.length === pin.points)
  const { held, partial, obscured, history, blind, reviewed } = c.officeReview
  const proof = JSON.parse(gunzipSync(Buffer.from(history, 'base64'), { maxOutputLength: 16000000 }).toString())
  check(proof.chain[0].digest === blind && proof.chain.at(-1).digest === reviewed &&
    proof.rallies.parent === blind && proof.openings.parent === blind &&
    (!pin.parent || pin.parent.freeze === blind))
  check(c.points.every((p,i) => !p.unresolved && !p.ending?.unresolved &&
    !!p.incomplete === partial.includes(i+1) && (!obscured.includes(i+1) || !p.opening?.servePlacement)))
  const coverage = ultraCoverage(c, held, {accepted: held, obscuredServes: obscured})
  const sample = sampleRows({openings: proof.openings, rallies: proof.rallies.events})
  const grade = qualitySummary({points: coverage.total, rows: coverage.rows},
    {source: 'ultra14', coverage, sample, video: true, tracking: true})
  check(coverage.review?.gapsLocated && coverage.review.openEndings === 0 &&
    coverage.review.completePoints + partial.length === pin.points &&
    coverage.rows[1].known === pin.contacts && grade.score === pin.score && pin.score > 90)
  if (replay) {
    // All adjudicated contacts must pass the normal scorer. Only the specific
    // partial points and their checked timeline windows may remain in review.
    const expected = [...partial.map(n => [n, 'unresolved or partial']),
      ...(c.windows ?? []).filter(w => w.gap).map(w => [0, 'Check timeline at ' + w.start])]
    const ordered = (items: unknown[]) => items.map(v => JSON.stringify(v)).sort()
    check(replay.score.phase === 'finished' && replay.ledger.length === pin.contacts &&
      same(ordered(replay.review), ordered(expected)))
  }
  return { coverage, sample }
}
