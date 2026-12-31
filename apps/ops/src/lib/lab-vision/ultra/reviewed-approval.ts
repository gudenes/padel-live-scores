import { continuation, hiddenOpening } from './reviewed-continuation.mjs'
import { createHash, verify } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { officeKey } from '@/lib/scouting/office-key'
import type { ReviewedChart } from './reviewed-batch'

export type SignedReview = { expires: number; signature: string }
const hex = /^[a-f0-9]{64}$/
const hash = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

function requireProof(ok: unknown): asserts ok {
  if (!ok) throw Error('Reviewed match evidence changed. Check the office approval and reviewed evidence.')
}

// A distinct purpose keeps status messages and research approvals out of this route.
// The signature binds all chart fields, including the hosted media, setup and local job.
export function checkSignature(chart: ReviewedChart, now?: number) {
  const { officeApproval, ...body } = chart
  requireProof(officeApproval && Number.isSafeInteger(officeApproval.expires) &&
    typeof officeApproval.signature === 'string' && /^[A-Za-z0-9_-]{86}$/.test(officeApproval.signature))
  const { expires, signature } = officeApproval
  if (now !== undefined) requireProof(expires > now && expires <= now + 86_400_000)
  const data = 'admin.padellabs.tech/ultra-1.4/reviewed-first-and-season/v1\n' + expires + '\n' + hash(JSON.stringify(body))
  requireProof(verify(null, Buffer.from(data), officeKey, Buffer.from(signature, 'base64url')))
}

type Decision = { point: number; call: string; ruling: string; evidence: string }
type Proof = {
  chain: { manifest: string; digest: string; chart: string }[]
  review: string
  supported: number[]
  decisions: Decision[]
  rallies: { reviewDigest: string }
  openings: { reviewDigest: string }
}

export function checkLineage(chart: ReviewedChart, proof: Proof) {
  const { held, partial, obscured } = chart.officeReview
  const indices = (ns: number[]) => Array.isArray(ns) && new Set(ns).size === ns.length &&
    ns.every(n => Number.isSafeInteger(n) && n > 0 && n <= chart.points.length)
  requireProof(indices(held) && indices(partial) && indices(obscured) && indices(proof.supported) &&
    partial.every(n => held.includes(n)) && obscured.every(n => partial.includes(n)) &&
    [proof.review, proof.rallies.reviewDigest, proof.openings.reviewDigest].every(h => hex.test(h)) &&
    proof.rallies.reviewDigest !== proof.openings.reviewDigest)
  const cleared = [...proof.supported, ...proof.decisions.map(d => d.point)]
  requireProof(indices(cleared) && same(new Set(cleared), new Set(held)) &&
    proof.decisions.every(d => ['keep','correct','unknown'].includes(d.call) &&
      typeof d.ruling === 'string' && d.ruling.trim() && typeof d.evidence === 'string' && d.evidence.trim()))
  // Check each archived chart against its own manifest. Bound cumulative expansion.
  let remaining = 48_000_000
  requireProof(proof.chain.length > 0 && proof.chain.length <= 32)
  const outcomes = (c: ReviewedChart) => c.points.map(p => [
    p.start, p.end, p.outcome, p.contacts.map(h => [h.player, h.t, h.shot, h.side ?? null]),
  ])
  const extension = continuation(chart)
  if (extension) {
    requireProof(proof.chain.length === 2 && proof.chain[0].digest === extension.blind &&
      !chart.delivery.parent && chart.officeReview.agreementPolicy === 'core-v2' &&
      hiddenOpening(chart, chart.points[extension.point - 1], extension.point))
  }
  for (const step of proof.chain) {
    requireProof(hash(step.manifest) === step.digest && remaining > 0)
    const raw = gunzipSync(Buffer.from(step.chart, 'base64'), { maxOutputLength: Math.min(12_000_000, remaining) })
    remaining -= raw.length
    requireProof(hash(raw) === JSON.parse(step.manifest).sums['chart.json'])
    const prior: ReviewedChart = JSON.parse(raw.toString())
    if (extension && step === proof.chain[0]) {
      // The digest above authenticates the entire original, including every
      // numbered observation after native scoring stopped. No arbitrary append.
      type Tail = { firstOrdinal: number; points: { server?: number; serviceTurn?: number; winner: string | null }[] }
      const london = extension.prefix === 47
      const stored = prior as ReviewedChart & { continuation?: Tail; separateObservations?: Tail }
      const tail = london ? stored.continuation : stored.separateObservations
      requireProof(prior.matchId === chart.matchId && prior.version === '1.4' &&
        prior.source.sha256 === extension.source && same(prior.players, chart.players) &&
        prior.points.length === extension.prefix && tail?.firstOrdinal === extension.point &&
        Array.isArray(tail.points) && tail.points.length + extension.prefix === extension.total &&
        chart.source.sha256 === extension.delivery)
      const recorded: Tail['points'] = [...prior.points, ...tail.points]
      for (const [i, old] of recorded.entries()) {
        const point = chart.points[i]
        requireProof(point.server === (old.server ?? old.serviceTurn) &&
          (london && i === 100 ? old.winner === null && point.winner === 'a' : old.winner === point.winner))
      }
      continue
    }
    requireProof(prior.matchId === chart.matchId && prior.version === '1.4' &&
      prior.source.sha256 === chart.source.sha256 && same(prior.players, chart.players) &&
      prior.points.length === chart.points.length && prior.points.every((p, i) =>
        p.winner === chart.points[i].winner && p.server === chart.points[i].server))
    if (step === proof.chain.at(-1)) requireProof(same(outcomes(prior), outcomes(chart)))
  }
}
