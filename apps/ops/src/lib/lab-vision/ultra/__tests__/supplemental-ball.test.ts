import { describe, it, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { verifySupplementalBall, type SupplementalBall } from '../supplemental-ball'

vi.mock('../research', () => ({}))
const bytes = (data: unknown) => Buffer.from(JSON.stringify(data))
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const manifest = bytes({ includeBallTracking: true, chunks: 2 })
const data = { ball: [{ t: 61, court: [4, 7] }], rackets: [{ t: 62, detections: [{ score: 0.8 }] }] }
const evidence: SupplementalBall = {
  policy: 'supplemental-ball-v1', requested: false, measured: true, reviewed: true,
  track: '1'.repeat(64), viewer: sha(manifest), chunk: '001.json',
}
function verify(proof = evidence, requested = false, measured = true, sample = data, stored = sample) {
  const blob = bytes(sample)
  const receipt = {
    setup: { duration: 100, includeBallTracking: measured },
    trackSHA256: evidence.track,
    viewer: { assets: [{ file: '001.json', size: blob.length, sha256: sha(blob) }] },
  }
  return verifySupplementalBall(proof, requested, receipt, manifest, async name => {
    expect(name).toBe('viewer/001.json')
    return bytes(stored)
  })
}

describe('additional Fast Lite measurements', () => {
  it('accepts a measured ball and racket sample without changing the scout request', async () => {
    const input = structuredClone(evidence)
    expect(await verify(input)).toEqual(evidence)
    expect(input.requested).toBe(false)
  })

  it('rejects reverse mismatches and unbound or unreviewed claims', async () => {
    await expect(verify(evidence, true)).rejects.toThrow()
    await expect(verify(evidence, false, false)).rejects.toThrow()
    for (const change of [
      { requested: true }, { measured: false }, { reviewed: false }, { policy: 'test' },
      { track: '2'.repeat(64) }, { viewer: '3'.repeat(64) }, { chunk: '000.json' }, { chunk: '../001.json' },
    ]) {
      await expect(verify({ ...evidence, ...change } as SupplementalBall)).rejects.toThrow()
    }
  })

  it('rejects empty or changed samples, including timestamps outside the named chunk', async () => {
    for (const sample of [
      { ...data, ball: [] }, { ...data, rackets: [] }, { ...data, ball: [{ t: 15, court: [5, 6] }] },
      { ...data, ball: [{ t: 61, court: [] }] }, { ...data, rackets: [{ t: 101, detections: [] }] },
    ]) {
      await expect(verify(evidence, false, true, sample)).rejects.toThrow()
    }
    await expect(verify(evidence, false, true, data, { ...data, ball: [] })).rejects.toThrow()
  })
})
