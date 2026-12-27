import { beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { researchParent, type replayResearch } from '../research'
import { reviewedDelivery, verifiedHistory } from '../correction-history'

vi.mock('../research', () => ({ researchParent: vi.fn(), ResearchError: class extends Error {} }))
const load = vi.mocked(researchParent)
const id = randomUUID()
const digest = 'a'.repeat(64)
const freeze = 'b'.repeat(64)
const next = 'c'.repeat(64)
const first = randomUUID()
const point = {
  start: 5, end: 9, server: 0, winner: 'A', outcome: 'winner', ending: { checked: true },
  contacts: [{ player: 0, shot: 'volley' }],
}
const previous = {
  matchId: id, purpose: 'benchmark', version: '1.4', fullCoverage: true,
  points: [{ ...point, unresolved: true }, point], runId: first,
}
const before = { player: 0, shot: 'volley', outcome: 'winner', contacts: 1, assist: null, creator: null }
const change = {
  point: 1, ruling: 'Valid contact', keepFlag: false, reviewedContacts: [] as number[],
  from: before, to: { ...before, outcome: 'forced', player: 2, shot: 'block', contacts: 2 },
}
const corrected = {
  ...point, outcome: 'forced', contacts: [...point.contacts, { player: 2, shot: 'block' }],
}
const revision = { number: 2, parent: digest, parentFreeze: freeze, history: 'empty', changes: [change] }
const delivery = { parent: { digest: next, freeze: 'd'.repeat(64) } }
const chart = {
  ...previous, points: [corrected, point], runId: randomUUID(), parentRunId: first, postBenchmark: true, revision,
}
const prior = {
  c: previous, b: { held: [1], stoppages: [], reviews: {} }, summary: { digest, freeze },
} as unknown as ReturnType<typeof replayResearch>
const active = {
  c: chart, b: { revision, held: [], stoppages: [], reviews: {} }, summary: { digest: next },
}
const log = { freeze, events: [], previousTag: 'empty', revisionLock: next }
const record = { raw: 'previous report', index: 'saved index', decisions: JSON.stringify(log) }
const run = (item = active) => verifiedHistory(item as unknown as ReturnType<typeof replayResearch>)

describe('corrected first reports', () => {
  beforeEach(() => {
    load.mockReset().mockResolvedValue({ prior, ...record })
  })

  it('only considers corrected 1.4 packets linked to an existing reviewed version', () => {
    expect(reviewedDelivery({ ...chart, delivery }, true)).toBe(true)
    expect(reviewedDelivery({ ...chart, delivery }, false)).toBe(false)
    expect(reviewedDelivery(chart, true)).toBe(false)
    expect(reviewedDelivery({ ...chart, delivery, postBenchmark: false }, true)).toBe(false)
    expect(reviewedDelivery({ postBenchmark: true, delivery }, true)).toBe(false)
  })

  it('binds the previous version and keeps the original evidence', async () => {
    expect(await run()).toEqual([record])
    expect(load).toHaveBeenCalledWith(id, digest)
    expect(await verifiedHistory(prior)).toEqual([])
  })

  it('rejects absent decisions, altered logs and changes locked to a different child', async () => {
    for (const decisions of [undefined, JSON.stringify({ ...log, events: [{}] }),
      JSON.stringify({ ...log, revisionLock: digest })]) {
      load.mockResolvedValueOnce({ prior, ...record, decisions })
      await expect(run()).rejects.toThrow()
    }
  })

  it('rejects changed identity, undeclared edits, wrong player credit and incomplete history', async () => {
    for (const mutate of [
      (a: typeof active) => { a.c.parentRunId = randomUUID() },
      (a: typeof active) => { a.c.points[1].start = 2 },
      (a: typeof active) => { a.c.points[0].winner = 'B' },
      (a: typeof active) => { a.c.revision.changes[0].to.player = 1 },
      (a: typeof active) => { a.c.revision.number = 3 },
      (a: typeof active) => { a.c.revision.parentFreeze = next },
      (a: typeof active) => { a.c.revision.changes.push(change) },
      (a: typeof active) => { a.c.revision.changes[0].reviewedContacts.push(1) },
    ]) {
      const item = structuredClone(active)
      mutate(item)
      await expect(run(item)).rejects.toThrow()
    }
  })
})
