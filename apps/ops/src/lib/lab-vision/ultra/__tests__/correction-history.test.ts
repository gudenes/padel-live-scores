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

  it('can revise a crossing and carry its order into the next point without changing that point', async () => {
    const order = [0, 1, 2, 3]
    const crossed = [1, 0, 2, 3]
    const crossing = { point: 1, t: 8, kind: 'crossing', from: order, to: crossed, confidence: 'high', evidence: 'Video' }
    const ends = { ...crossing, point: 2, t: 12, kind: 'ends', to: [3, 2, 1, 0] }
    const bridge = { ...ends, from: crossed }
    const another = { ...crossing, point: 3, t: 20 }
    const nextPoint = { ...point, start: 12, end: 15 }
    const last = { ...point, start: 18, end: 23 }
    const old = {
      ...prior,
      c: { ...previous, points: [previous.points[0], nextPoint, last], positionChanges: [ends, another] },
    } as unknown as typeof prior
    const changes = [
      { ...change, positions: { before: [] as typeof crossing[], after: [crossing] } },
      { ...change, point: 2, to: before, positions: { before: [ends], after: [bridge] } },
    ]
    const rev = { ...revision, changes }
    const child = {
      ...active, b: { ...active.b, revision: rev },
      c: { ...chart, points: [corrected, nextPoint, last], positionChanges: [crossing, bridge, another], revision: rev },
    }
    load.mockResolvedValue({ prior: old, ...record })
    expect(await run(child as typeof active)).toEqual([record])
    for (const mutate of [
      (a: typeof child) => { a.c.revision.changes[1].positions.before = [] },
      (a: typeof child) => { a.c.revision.changes[1].positions.after = [ends] },
      (a: typeof child) => { a.c.revision.changes[1].positions.after.push(another) },
      (a: typeof child) => { a.c.revision.changes[1].positions.after[0].point = 1 },
      (a: typeof child) => { a.c.revision.changes[1].positions.after[0].t = 9 },
      (a: typeof child) => { a.c.revision.changes[1].positions.after[0].t = 16 },
      (a: typeof child) => { a.c.positionChanges[2].t++ },
      (a: typeof child) => { a.c.positionChanges.reverse() },
      (a: typeof child) => { a.c.points[2].server = 2 },
      (a: typeof child) => { a.c.points[1].start++ },
      (a: typeof child) => { a.c.points[1].contacts[0].player = 3 },
      (a: typeof child) => { a.c.revision.changes.pop() },
    ]) {
      const bad = structuredClone(child)
      mutate(bad)
      await expect(run(bad as typeof active)).rejects.toThrow()
    }
  })

  it('accepts a fully observed provisional parent only behind a clean reviewed revision', async () => {
    const opening = { ...previous.points[0], ending: { checked: true, evidence: 'Clip' }, incomplete: false }
    const untouched = { ...point, ending: { checked: true, evidence: 'Clip' }, incomplete: false }
    const windows = [{ start: 0, end: 18, count: 2, checked: true, gap: false }]
    const ancestor = {
      c: { ...previous, points: [opening, untouched], windows },
      b: { ...prior.b, provisional: true }, summary: { ...prior.summary, provisional: true },
    }
    const item = { ...active, c: { ...chart, points: [Object.assign({}, corrected, { incomplete: false }), untouched], windows } }
    const attach = (a: typeof ancestor) => load.mockResolvedValueOnce({ prior: a as unknown as typeof prior, ...record })
    attach(ancestor)
    expect(await run(item)).toEqual([record])
    await expect(verifiedHistory(ancestor as unknown as typeof prior)).rejects.toThrow()
    for (const mutate of [
      (a: typeof ancestor) => { a.b.provisional = false },
      (a: typeof ancestor) => { a.summary.provisional = false },
      (a: typeof ancestor) => { a.b.held.push(2) },
      (a: typeof ancestor) => { a.c.points[0].incomplete = true },
      (a: typeof ancestor) => { a.c.points[0].ending.evidence = ' ' },
      (a: typeof ancestor) => { a.c.fullCoverage = false },
      (a: typeof ancestor) => { a.c.windows[0].gap = true },
      (a: typeof ancestor) => { a.c.windows[0].checked = false },
      (a: typeof ancestor) => { a.c.windows.length = 0 },
    ]) {
      const bad = structuredClone(ancestor)
      mutate(bad)
      attach(bad)
      await expect(run({ ...item, c: { ...item.c, windows: bad.c.windows } } as typeof active)).rejects.toThrow()
    }
  })

  it('only extends an open point for additional reviewed strokes within its original boundaries', async () => {
    const evidence = 'At 10s the opponent blocks the volley back before the next serve.'
    const stroke = { ...point.contacts[0], t: 8, side: 'forehand', order: [0, 1, 2, 3] }
    const following = { ...point, start: 13, end: 16 }
    const old = {
      ...prior,
      c: { ...previous, points: [{ ...previous.points[0], contacts: [stroke] }, following] },
    } as unknown as typeof prior
    const reviewed = {
      ...corrected, end: 11, ending: { checked: true, secondLook: evidence },
      contacts: [stroke, { ...stroke, t: 10, player: 2, shot: 'block' }],
    }
    const rev = { ...revision, changes: [{ ...change, endExtension: { before: 9, after: 11, evidence } }] }
    const item = {
      ...active, b: { ...active.b, revision: rev },
      c: { ...chart, points: [reviewed, following] as [typeof reviewed, typeof following], revision: rev },
    }
    load.mockResolvedValue({ prior: old, ...record })
    expect(await run(item)).toEqual([record])
    for (const mutate of [
      (a: typeof item) => { a.c.points[0].start++ },
      (a: typeof item) => { a.c.points[0].end++ },
      (a: typeof item) => { a.c.points[0].server++ },
      (a: typeof item) => { a.c.points[0].winner = 'B' },
      (a: typeof item) => { a.c.points[0].ending.secondLook = 'different evidence' },
      (a: typeof item) => { a.c.points[0].ending.checked = false },
      (a: typeof item) => { a.c.points[0].contacts[0].t++ },
      (a: typeof item) => { a.c.points[0].contacts[0].shot = 'lob' },
      (a: typeof item) => { a.c.points[0].contacts[0].side = 'backhand' },
      (a: typeof item) => { a.c.points[0].contacts[0].player++ },
      (a: typeof item) => { a.c.points[0].contacts[0].order.reverse() },
      (a: typeof item) => { a.c.points[0].contacts[1].t = 9 },
      (a: typeof item) => { a.c.points[0].contacts[1].t = 12 },
      (a: typeof item) => { a.c.revision.changes[0].endExtension.before-- },
      (a: typeof item) => { a.c.points[0].end = a.c.revision.changes[0].endExtension.after = 14 },
      (a: typeof item) => { a.c.points[0].ending.secondLook = a.c.revision.changes[0].endExtension.evidence = ' ' },
      (a: typeof item) => { Reflect.deleteProperty(a.c.revision.changes[0], 'endExtension') },
      (a: typeof item) => { a.c.points[0].contacts.shift(); a.c.revision.changes[0].to.contacts-- },
    ]) {
      const bad = structuredClone(item)
      mutate(bad)
      await expect(run(bad)).rejects.toThrow()
    }
    load.mockResolvedValueOnce({ prior: { ...old, b: { ...old.b, held: [] } }, ...record, decisions: undefined })
    await expect(run(item)).rejects.toThrow()
  })
})
