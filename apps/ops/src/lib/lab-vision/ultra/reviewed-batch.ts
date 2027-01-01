import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { originalReceiptQuality, qualitySummary } from '@/lib/scouting/data-quality'
import { ultraCoverage } from '@/lib/scouting/ultra-coverage'
import { sampleRows } from '@/lib/scouting/sample-rows'
import { checkLineage, checkSignature, type SignedReview } from './reviewed-approval'
import pins from './reviewed-batch.json'
import type { compile } from './ultra.mjs'

type Pin = (typeof pins)[keyof typeof pins]
type Base = Parameters<typeof ultraCoverage>[0]
export type ReviewedChart = Omit<Base, 'points'> & {
  points: (Base['points'][number] & { server: number })[]
  players: { id: string; name: string }[]
  officeApproval?: SignedReview
  version: string
  purpose: string
  matchId: string
  officeReview: { externalLedger?: { manifest: string; chart: string }; agreementPolicy?: 'core-v2'; blind: string; reviewed: string; history: string; held: number[]; partial: number[]; obscured: number[] }
  source: { sha256: string; duration: number; processedVideoId?: string }
  videoSetup: { size: number; includeBallTracking: boolean }
  delivery: { jobId: string; local?: unknown; parent?: {freeze: string; digest: string}; independent?: unknown; supplementalBall?: unknown }
}
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest('hex')
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Reviewed match evidence changed. Recheck the approved version, source and recording gaps.')
}

// The original ten archives retain their exact verification rules. New approvals
// identify the reviewed version with an offline signature, independent of batch.
export function reviewedBatch(c: ReviewedChart, replay?: ReturnType<typeof compile>, importing = !!replay) {
  const { videoSetup, delivery, ...fixed } = c
  const { processedVideoId: video, ...source } = c.source
  const pin: Pin | undefined = c.officeApproval === undefined && Object.hasOwn(pins, c.matchId) ? pins[c.matchId as keyof typeof pins] : undefined
  check(c.version === '1.4' && c.purpose === 'first-report' && typeof c.fullCoverage === 'boolean')
  if (pin) {
    check(!c.fullCoverage && sha(JSON.stringify({ ...fixed, source })) === pin.content &&
      videoSetup.size === pin.bytes && delivery.jobId === pin.job &&
      same(delivery.parent ?? null, pin.parent) && source.sha256 === pin.source && c.points.length === pin.points)
  } else {
    checkSignature(c, importing ? Date.now() : undefined)
  }
  check(video && videoSetup.includeBallTracking === true && delivery.local &&
    delivery.independent === undefined && delivery.supplementalBall === undefined)
  const { held, partial, obscured, history, blind, reviewed } = c.officeReview
  const proof = JSON.parse(gunzipSync(Buffer.from(history, 'base64'), { maxOutputLength: 16000000 }).toString())
  check(proof.chain[0].digest === blind && proof.chain.at(-1).digest === reviewed &&
    proof.rallies.parent === blind && proof.openings.parent === blind &&
    (!delivery.parent || delivery.parent.freeze === blind))
  if (!pin) checkLineage(c, proof)
  check(c.points.every((p,i) => !p.unresolved && !p.ending?.unresolved &&
    !!p.incomplete === partial.includes(i+1) && (!obscured.includes(i+1) || !p.opening?.servePlacement)))
  const coverage = ultraCoverage(c, held, {accepted: held, obscuredServes: obscured})
  const sample = sampleRows({openings: proof.openings, rallies: proof.rallies.events})
  // The policy is part of the signed chart. Never reinterpret an old
  // authorization under a new threshold calculation, or let a new one opt out.
  const policy = c.officeReview.agreementPolicy
  if (!pin && importing) check(policy === 'core-v2')
  check(policy === undefined || policy === 'core-v2')
  const gradeForRelease = policy === undefined ? originalReceiptQuality : qualitySummary
  const grade = gradeForRelease({points: coverage.total, rows: coverage.rows},
    {source: 'ultra14', coverage, sample, video: true, tracking: true})
  const contacts = c.points.reduce((n, p) => n + p.contacts.length, 0)
  const located = c.fullCoverage
    ? partial.length === 0 && coverage.recording && coverage.recording.flagged === 0 &&
      coverage.recording.seconds >= source.duration - 0.001
    : coverage.review?.gapsLocated
  check(located && (coverage.review?.openEndings ?? coverage.disputed) === 0 &&
    (coverage.review?.completePoints ?? coverage.unflagged) + partial.length === c.points.length &&
    coverage.rows[1].known === contacts && grade.score !== null && grade.score > 90 &&
    (!pin || (contacts === pin.contacts && grade.score === pin.score)))
  if (replay) {
    // All adjudicated contacts must pass the normal scorer. Only the specific
    // partial points and their checked timeline windows may remain in review.
    const expected = [...partial.map(n => [n, 'unresolved or partial']),
      ...(c.windows ?? []).filter(w => w.gap).map(w => [0, 'Check timeline at ' + w.start])]
    const ordered = (items: unknown[]) => items.map(v => JSON.stringify(v)).sort()
    check(replay.score.phase === 'finished' && replay.ledger.length === contacts &&
      same(ordered(replay.review), ordered(expected)))
  }
  return { coverage, sample }
}
