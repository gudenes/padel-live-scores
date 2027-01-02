import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { originalReceiptQuality, priorCoreQuality, qualitySummary } from '@/lib/scouting/data-quality'
import { ultraCoverage } from '@/lib/scouting/ultra-coverage'
import { scoredAgreement } from '@/lib/scouting/data-quality'
import { sampleRows } from '@/lib/scouting/sample-rows'
import { checkLineage, checkSignature, type SignedReview } from './reviewed-approval'
import { verifiedComparisons } from './verified-comparisons'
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
  officeReview: { resolutionPolicy?: 'video-v1'; qualityPolicy?: 'weighted-v2'; externalLedger?: { manifest: string; chart: string }; agreementPolicy?: 'core-v2'; blind: string; reviewed: string; history: string; held: number[]; partial: number[]; obscured: number[] }
  source: { sha256: string; duration: number; processedVideoId?: string }
  videoSetup: { size: number; includeBallTracking: boolean }
  delivery: { jobId: string; local?: unknown; parent?: {freeze: string; digest: string}; independent?: unknown; supplementalBall?: unknown }
}
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest('hex')
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Reviewed match evidence changed. Recheck the approved version, source and recording gaps.')
}

// Bind each one-time supplemental reading to its original independent sample.
// Counts are recomputed, never taken from an asserted grade.
const expansions = new Map([
  ['f0aa2dea71b7e34c15dc4cd7df826fbaa793f18fc2f8af02f0400592b472fa37',
    ['28d948baa144e9416b6e65b7524a1ccd66d368f0057b1d7e88fb0bfa7dfb3713', '6c1fa578ad155ef996ddea085e7eba7fe3571ee26cb8c536cb378a8534451cfa']],
  ['cbe8df06039d43a6359fcaf6a21a227e52e7ca8fe3a2e608caa841c9fccaf60d',
    ['538c611b73d36c43ab2a9999859a77722dcf48624e44ba248d65160b0dfd0753', 'dfd79576016e38f5a51f79e085c5cad565ce4eb34c7bb5c87343a0ccb4398a50']],
  ['547621184bb1d1cf1bc0f4825aaeb44612927113fdec30b8bb88ef9fbaf5d284',
    ['505e021f21c6be36b875b61641a3970223e0c64a07266e5a11e6fff7126b11ee', '17717fd18be303b5bacdb208828bb738207b767e28f401849486413aa1bbfbc8']],
  ['8cbe847d7230fde541f723c08bc56642ea95ed67aef620a3699882c4e22e4ce2',
    ['31ef51456fcd9a4acfcbc63db7f13b62c186d64896a31185a8c435c5c1cd9a2b', 'cf9372dfeeda32582abb1874c44153a6a285bc5f5f18fd052a0f71742ec98ea6']],
])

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
  const expansion = expansions.get(blind)
  if (expansion) {
    const audit = proof.expansion
    check(c.officeReview.qualityPolicy === 'weighted-v2' && audit && audit.plan.id === c.matchId &&
      audit.plan.freeze === blind && sha(JSON.stringify(audit)) === expansion[0] &&
      proof.chain.length === 2 && JSON.parse(proof.chain[1].manifest).sums['chart.json'] === expansion[1])
    const measured = sample.filter(scoredAgreement)
    check(same(measured.map(r => r.label), audit.labels) &&
      same(measured.map(r => [r.known, r.total]), audit.original))
    measured.forEach((row, i) => {
      row.known += audit.added[i][0]
      row.total += audit.added[i][1]
    })
    check(same(measured.map(r => [r.known, r.total]), audit.combined))
  }
  // The policy is part of the signed chart. Never reinterpret an old
  // authorization under a new threshold calculation, or let a new one opt out.
  const policy = c.officeReview.agreementPolicy
  if (!pin && importing) check(policy === 'core-v2')
  check(policy === undefined || policy === 'core-v2')
  const weighted = c.officeReview.qualityPolicy
  check(weighted === undefined || (weighted === 'weighted-v2' && policy === 'core-v2' && !pin))
  const resolution = c.officeReview.resolutionPolicy
  check(resolution === undefined ? proof.resolutions === undefined :
    resolution === 'video-v1' && weighted === 'weighted-v2' && !pin && !!c.officeApproval)
  const verified = resolution ? verifiedComparisons(c, proof, sample, !!expansion) : undefined
  const gradeForRelease = policy === undefined ? originalReceiptQuality : weighted ? qualitySummary : priorCoreQuality
  const grade = gradeForRelease({points: coverage.total, rows: coverage.rows},
    {source: 'ultra14', coverage, sample, verified, video: true, tracking: true})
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
  return { coverage, sample, ...(verified ? { verified } : {}) }
}
