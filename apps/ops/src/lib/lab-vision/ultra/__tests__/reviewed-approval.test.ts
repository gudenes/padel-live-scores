import { createHash, randomUUID, sign } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { reviewedBatch, type ReviewedChart } from '../reviewed-batch'

const keys = await vi.hoisted(async () => (await import('node:crypto')).generateKeyPairSync('ed25519'))
vi.mock('@/lib/scouting/office-key', () => ({ officeKey: keys.publicKey }))
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const pack = (s: string) => gzipSync(s).toString('base64')

function fixture(matched: number, expires = Date.now() + 60_000, hold = false, legacy = false, technique = 0) {
  const matchId = randomUUID()
  const players = Array.from({ length: 4 }, (_, i) => ({ id: randomUUID(), name: 'Player ' + i }))
  const points = Array.from({ length: 100 }, (_, i) => ({
    winner: 'a', outcome: 'winner', start: i, end: i + .8, server: 0,
    contacts: [{ shot: 'volley', t: i + .5, player: 0, side: 'forehand' }],
  }))
  const source = { sha256: sha(matchId), duration: 100 }
  const original = JSON.stringify({ matchId, version: '1.4', points, players, source })
  const manifest = JSON.stringify({ sums: { 'chart.json': sha(original) } })
  const digest = sha(manifest)
  const metric = { matched, total: 100 }
  const proof = {
    chain: [{ manifest, digest, chart: pack(original) }],
    review: sha('review'), supported: [],
    decisions: [{ point: 1, call: hold ? 'hold' : 'keep', evidence: 'Replay', ruling: 'Volley' }],
    rallies: { parent: digest, reviewDigest: sha('rallies'), events: { metrics: { winner: metric, outcome: metric } } },
    openings: { parent: digest, reviewDigest: sha('openings'), metrics: { servePlacement: metric, returnTechnique: { matched: technique, total: 100 } } },
  }
  const chart: ReviewedChart = {
    matchId, version: '1.4', purpose: 'first-report', fullCoverage: true,
    source: { ...source, processedVideoId: randomUUID() }, players, points,
    windows: [{ start: 0, end: 100, checked: true, gap: false }],
    videoSetup: { size: 900, includeBallTracking: true },
    delivery: { local: { attemptId: randomUUID(), receipt: sha('tracking') }, jobId: randomUUID() },
    officeReview: { ...(!legacy && { agreementPolicy: 'core-v2' as const }), blind: digest, reviewed: digest, held: [1], partial: [], obscured: [], history: pack(JSON.stringify(proof)) },
  }
  const message = 'admin.padellabs.tech/ultra-1.4/reviewed-first-and-season/v1\n' + expires + '\n' + sha(JSON.stringify(chart))
  chart.officeApproval = { expires, signature: sign(null, Buffer.from(message), keys.privateKey).toString('base64url') }
  return chart
}

it('recalculates the grade for unseen matches and uses the floored score strictly above 90', () => {
  // 100% complete, 100% fields, 73% agreement produces 91. 72% produces 90.
  expect(reviewedBatch(fixture(73), undefined, true).coverage.total).toBe(100)
  expect(() => reviewedBatch(fixture(72), undefined, true)).toThrow()
  expect(() => reviewedBatch(fixture(70), undefined, true)).toThrow()
  expect(() => reviewedBatch(fixture(69), undefined, true)).toThrow()
})
it('requires authentic review, a cleared ending and the exact signed recording', () => {
  const c = fixture(100)
  expect(() => reviewedBatch({ ...c, officeApproval: undefined }, undefined, true)).toThrow()
  expect(() => reviewedBatch(fixture(100, Date.now() + 60_000, true), undefined, true)).toThrow()
  c.source.processedVideoId = randomUUID()
  expect(() => reviewedBatch(c, undefined, true)).toThrow()
})
it('requires current permission to import but keeps historical quality readable', () => {
  const expired = fixture(100, Date.now() - 1)
  expect(() => reviewedBatch(expired, undefined, true)).toThrow()
  expect(() => reviewedBatch(fixture(100, Date.now() + 172_800_000), undefined, true)).toThrow()
  expect(reviewedBatch(expired).coverage.total).toBe(100)
})

it('keeps technique disagreements visible and requires a newly signed policy for new imports', () => {
  const result = reviewedBatch(fixture(73), undefined, true)
  expect(result.sample).toContainEqual({ label: 'Return technique', known: 0, total: 100 })
  expect(() => reviewedBatch(fixture(72, undefined, false, false, 100), undefined, true)).toThrow()
  const old = fixture(72, undefined, false, true, 100)
  expect(reviewedBatch(old).coverage.total).toBe(100)
  expect(() => reviewedBatch(old, undefined, true)).toThrow()
  old.officeReview.agreementPolicy = 'core-v2'
  expect(() => reviewedBatch(old, undefined, true)).toThrow()
})
