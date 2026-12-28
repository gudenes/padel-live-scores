import { randomUUID } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { archive14, pretty, sha, type Evidence14 } from '../standard14'
import { loadResearch, replayResearch } from '../research'

vi.mock('../research', () => ({ loadResearch: vi.fn(), replayResearch: vi.fn() }))
vi.mock('../correction-history', () => ({ verifiedHistory: async () => [] }))
vi.mock('../ultra.mjs', () => ({ compile: () => ({ ready: true, review: [], document: {} }) }))

const size = 3442963774
const receipt = { bytes: size, sourceSHA256: 'a'.repeat(64) }
const id = randomUUID()
const parent = { digest: 'c'.repeat(64), freeze: 'd'.repeat(64) }
function fixture(fields: Record<string, unknown> = {}) {
  const c = {
    purpose: 'benchmark',
    matchId: id,
    fullCoverage: true,
    runId: randomUUID(),
    source: { sha256: receipt.sourceSHA256 },
    videoSetup: { includeBallTracking: false, ...fields },
  }
  const b = {
    chart: JSON.stringify(c),
    manifest: JSON.stringify({
      sums: {
        'analysis.json': sha(pretty({ ready: true, review: [], document: {} })),
        'admin.json': sha(pretty({ revision: 0, writeId: c.runId, document: {} })),
      },
    }),
  }
  const summary = { ...parent, held: [] }
  vi.mocked(loadResearch).mockResolvedValue({ b, s: summary } as unknown as Awaited<ReturnType<typeof loadResearch>>)
  vi.mocked(replayResearch).mockReturnValue({ c, b, summary } as unknown as ReturnType<typeof replayResearch>)
  const delivery = { parent, local: { attemptId: randomUUID(), receipt: 'e'.repeat(64) } }
  const chart = {
    ...c,
    runId: randomUUID(),
    purpose: 'first-report',
    delivery,
    source: { ...c.source, processedVideoId: randomUUID() },
    videoSetup: { ...c.videoSetup, size, upload: 'existing' },
  }
  return { chart, delivery, source: receipt.sourceSHA256, packet: { chart } } as unknown as Evidence14
}

describe('recording size in the reviewed Ultra 1.4 archive', () => {
  it('uses the verified byte count only in the delivery and preserves the exact unsized parent', async () => {
    const evidence = fixture()
    const archive = JSON.parse(gunzipSync(await archive14(id, evidence, receipt)).toString())
    const original = JSON.parse(JSON.parse(archive.original.research).chart)
    expect(original.videoSetup).toEqual({ includeBallTracking: false })
    expect(archive.packet.chart.videoSetup.size).toBe(size)
  })

  it('continues to accept an exact original size without a local receipt', async () => {
    const evidence = fixture({ size })
    delete evidence.delivery.local
    await expect(archive14(id, evidence)).resolves.toBeInstanceOf(Buffer)
  })

  it.each([null, 0, size - 1, String(size)])('never replaces an explicit parent size of %s', async (value) => {
    await expect(archive14(id, fixture({ size: value }), receipt)).rejects.toThrow(/recording size/)
  })

  it('requires a linked local receipt with both matching bytes and original source digest', async () => {
    const evidence = fixture()
    for (const proof of [undefined, { ...receipt, bytes: size + 1 }, { ...receipt, sourceSHA256: 'b'.repeat(64) }])
      await expect(archive14(id, evidence, proof)).rejects.toThrow(/recording size/)
    delete evidence.delivery.local
    await expect(archive14(id, evidence, receipt)).rejects.toThrow(/recording size/)
  })

  it('still rejects changed scouting fields and different tracking requests', async () => {
    const evidence = fixture()
    evidence.chart.videoSetup.includeBallTracking = true
    await expect(archive14(id, evidence, receipt)).rejects.toThrow(/original measurement/)
    const changed = fixture()
    changed.chart.source.sha256 = 'f'.repeat(64)
    await expect(archive14(id, changed, receipt)).rejects.toThrow(/original measurement/)
  })
})
