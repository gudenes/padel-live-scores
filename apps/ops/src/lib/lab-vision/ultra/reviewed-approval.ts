import { checkVisiblePrefix, continuation, hiddenOpening, matchesContinuationOrder } from './reviewed-continuation.mjs'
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
      (extension.gaps ?? [{ n: extension.point }]).every(({ n }) => hiddenOpening(chart, chart.points[n - 1], n)))
  }
  for (const step of proof.chain) {
    requireProof(hash(step.manifest) === step.digest && remaining > 0)
    const raw = gunzipSync(Buffer.from(step.chart, 'base64'), { maxOutputLength: Math.min(12_000_000, remaining) })
    remaining -= raw.length
    requireProof(hash(raw) === JSON.parse(step.manifest).sums['chart.json'])
    const prior: ReviewedChart = JSON.parse(raw.toString())
    if (step === proof.chain[0]) requireProof(checkVisiblePrefix(chart, prior))
    if (extension && step === proof.chain[0]) {
      // The digest above authenticates the entire original, including every
      // numbered observation after native scoring stopped. No arbitrary append.
      type Tail = { firstOrdinal?: number; points: { server?: number; serviceTurn?: number; winner: string | null }[] }
      const london = extension.prefix === 47
      const stored = prior as ReviewedChart & {
        laterObservations?: Tail; observationLedger?: Tail
        continuation?: Tail; separateObservations?: Tail
        partialLedger?: Tail & { observations?: Tail; sha256: string; afterPoint: number; separatePoints: number; separateContacts: number }
      }
      let tail = london || extension.embedded ? stored.continuation : stored.separateObservations
      if (extension.externalCut) {
        const archive = chart.officeReview.externalLedger
        requireProof(archive && remaining > 0 &&
          hash(archive.manifest) === '99413468130c4edd0abb1838f8dce616b72a0ea193d664261f4ab84139b3de90')
        const raw = gunzipSync(Buffer.from(archive.chart, 'base64'), { maxOutputLength: Math.min(3_000_000, remaining) })
        remaining -= raw.length
        const manifest = JSON.parse(archive.manifest)
        requireProof(hash(raw) === '8ea614eaf07cc9e4d1f898ee01052d7e6ea0f762d58bfe124e9e58ce61720656' &&
          manifest.nativeDigest === extension.blind && manifest.matchId === chart.matchId)
        const ledger = JSON.parse(raw.toString())
        requireProof(same(ledger.players, chart.players) && ledger.runId === manifest.runId)
        tail = ledger
      }
      if (extension.linkedSupplement) {
        const archive = chart.officeReview.externalLedger
        requireProof(archive && remaining > 0)
        const raw = gunzipSync(Buffer.from(archive.chart, 'base64'), { maxOutputLength: Math.min(3_000_000, remaining) })
        remaining -= raw.length
        requireProof(hash(raw) === 'ab259b12919d152164fb56183e15c877287cc4c20a009da2b137dea166443ccf' &&
          hash(raw) === JSON.parse(archive.manifest).sums['later-ledger.json'])
        const supplement = JSON.parse(raw.toString())
        requireProof(supplement.matchId === chart.matchId && supplement.source.sha256 === extension.source &&
          same(supplement.players, chart.players) && supplement.firstObserved === 71 &&
          supplement.points.length === 43 && supplement.fragments.length === 1 &&
          supplement.fragments[0].afterObserved === 100)
        const all = [...supplement.points]
        all.splice(30, 0, supplement.fragments[0])
        tail = { points: all }
      }
      if (extension.scoreGap) tail = stored.partialLedger
      if (extension.insertion) tail = stored.partialLedger?.observations
      if (extension.archive) tail = stored[extension.archive]
      if (extension.linked) {
        // The signed blind chart authenticates the manifest, which binds the separate observations.
        const link = stored.partialLedger
        const archive = chart.officeReview.externalLedger
        requireProof(link && archive && link.afterPoint === extension.prefix &&
          link.separatePoints === extension.total - extension.prefix && hash(archive.manifest) === link.sha256 && remaining > 0)
        const bytes = gunzipSync(Buffer.from(archive.chart, 'base64'), { maxOutputLength: Math.min(3_000_000, remaining) })
        remaining -= bytes.length
        requireProof(hash(bytes) === JSON.parse(archive.manifest).sums['observations-final.json'])
        const ledger = JSON.parse(bytes.toString())
        requireProof(ledger.matchId === chart.matchId && same(ledger.players, chart.players) &&
          ledger.source.sha256 === extension.source && matchesContinuationOrder(chart, ledger) &&
          ledger.points.reduce((sum: number, p: { contacts: unknown[] }) => sum + p.contacts.length, 0) === link.separateContacts)
        tail = ledger
      }
      requireProof(prior.matchId === chart.matchId && prior.version === '1.4' &&
        prior.source.sha256 === extension.source && same(prior.players, chart.players) &&
        prior.points.length === extension.prefix && tail && matchesContinuationOrder(chart, tail) &&
        chart.source.sha256 === extension.delivery)
      const recorded: Tail['points'] = [...prior.points, ...tail.points]
      for (const [i, old] of recorded.entries()) {
        const n = extension.insertion && i + 1 >= extension.insertion ? i + 2 : i + 1
        const point = chart.points[n - 1]
        requireProof(point.server === (old.server ?? old.serviceTurn ?? extension.gaps?.find(g => g.n === n)?.server) &&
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
