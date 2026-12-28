import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compile } from '../ultra.mjs'
import { researchParent } from '../research'
import { verifiedHistory } from '../correction-history'

vi.mock('../research', () => ({ researchParent: vi.fn(), ResearchError: class extends Error {} }))
vi.mock('../ultra.mjs', () => ({ compile: vi.fn() }))

const original = 'a'.repeat(64), freeze = 'b'.repeat(64), active = 'c'.repeat(64)
const load = vi.mocked(researchParent)
const replay = vi.mocked(compile)
const evidence = 'Two views confirm the last touch and the change on the scoreboard.'
const shot = (t: number, player: number) => ({ t, player, order: [0, 1, 2, 3], shot: 'volley' })
const rally = (start = 1, winner = 'a') => ({
  start, end: start + 5, server: 0, winner, outcome: winner === 'a' ? 'winner' : 'forced',
  contacts: [shot(start, 0), shot(start + 1, 2), shot(start + 2, 0)],
  ending: { checked: true, secondLook: evidence },
})
const call = (p: ReturnType<typeof rally>) => ({
  player: p.contacts.at(-1)?.player ?? p.server, shot: p.contacts.at(-1)?.shot ?? null, outcome: p.outcome,
  contacts: p.contacts.length, assist: null, creator: null,
})
function fixture<T extends ReturnType<typeof rally>, E>(before: T[], after: T[], extensions: E[]) {
  const prior = {
    c: { fullCoverage: true, runId: 'old', points: before },
    b: { held: [1], stoppages: [] }, summary: { digest: original, freeze },
  }
  const revision = {
    number: 2, parent: original, parentFreeze: freeze, history: 'empty',
    changes: extensions.map((extension, i) => ({
      point: i + 1, ruling: 'Confirmed on replay', reviewedContacts: [], keepFlag: false,
      from: call(before[i]), to: call(after[i]), ...extension,
    })),
  }
  const child = {
    c: { ...prior.c, points: after, runId: 'new', parentRunId: 'old', postBenchmark: true, revision },
    b: { revision, held: [], stoppages: [] }, summary: { digest: active },
  }
  const record = {
    raw: 'original', index: 'index',
    decisions: JSON.stringify({ freeze, previousTag: 'empty', events: [], revisionLock: active }),
  }
  load.mockResolvedValue({ prior, ...record } as unknown as Awaited<ReturnType<typeof researchParent>>)
  return child
}
const check = (v: unknown) => verifiedHistory(v as Parameters<typeof verifiedHistory>[0])
const doubleFault = () => {
  const df = {
    ...rally(1, 'b'), outcome: 'double_fault', contacts: [] as ReturnType<typeof shot>[],
    firstFault: 1, reviewed: true, reason: 'Two missed serves', opening: { secondFaultReason: 'net' },
    ending: { status: 'double-fault', checked: true, evidence: 'Long then net', secondLook: evidence },
  }
  return fixture([{ ...df, unresolved: true }], [{ ...df, unresolved: false }], [{}])
}
const retimed = () => {
  const p = rally(), q = rally(12)
  const updated = { ...p, end: 9, contacts: [shot(1, 0), shot(2, 3), shot(8, 0)] }
  return fixture([p, q], [updated, q], [{ endExtension: {
    before: 6, after: 9, evidence, mode: 'replace-last', replacements: [{ hit: 2, evidence }],
  } }])
}
const transposed = () => fixture(
  [rally(), rally(11, 'b'), rally(21)], [rally(1, 'b'), rally(11), rally(21)],
  [{ winnerCorrection: { before: 'a', after: 'b', evidence } },
    { winnerCorrection: { before: 'b', after: 'a', evidence } }],
)
function scores(mid: string, last = '15–15') {
  const state = (score: string) => ({ score, phase: 'playing', sets: [{ a: 1, b: 0 }] })
  return { scoreCheckpoints: [
    { before: state('0–0'), after: state(mid) },
    { before: state(mid), after: state(last) },
    { before: state(last), after: state('30–15') },
  ] } as unknown as ReturnType<typeof compile>
}
describe('reviewing existing full recordings', () => {
  beforeEach(() => {
    load.mockReset()
    replay.mockReset().mockReturnValueOnce(scores('15–0')).mockReturnValue(scores('0–15'))
  })
  it('attributes zero live contacts to the verified double-fault server without a shot', async () => {
    const item = doubleFault()
    expect(item.c.revision.changes[0].to).toMatchObject({ player: 0, shot: null, contacts: 0 })
    await expect(check(item)).resolves.toHaveLength(1)
  })
  it('rejects empty rallies, missing proof, changed attempts, swapped servers or fabricated last hits', async () => {
    for (const edit of [
      (p: ReturnType<typeof doubleFault>) => { p.c.points[0].outcome = 'winner' },
      (p: ReturnType<typeof doubleFault>) => { p.c.points[0].server = 1 },
      (p: ReturnType<typeof doubleFault>) => { p.c.points[0].firstFault = 2 },
      (p: ReturnType<typeof doubleFault>) => { p.c.points[0].ending.secondLook = 'Long then net' },
      (p: ReturnType<typeof doubleFault>) => { p.c.points[0].winner = 'a' },
      (p: ReturnType<typeof doubleFault>) => { p.c.points[0].opening.secondFaultReason = 'wide' },
      (p: ReturnType<typeof doubleFault>) => { p.c.points[0].contacts.push(shot(4, 0)) },
      (p: ReturnType<typeof doubleFault>) => { p.c.revision.changes[0].to.player = 1 },
    ]) {
      const bad = structuredClone(doubleFault())
      edit(bad)
      await expect(check(bad)).rejects.toThrow()
    }
  })
  it('retains low confidence on a previously held contact only with a documented second look', async () => {
    const original = rally()
    Object.assign(original.contacts[1], { confidence: 'low' })
    const revised = { ...original, reviewed: true }
    await expect(check(fixture([original], [revised], [{}]))).resolves.toHaveLength(1)
    const missing = { ...revised, ending: { checked: true, secondLook: '' } }
    await expect(check(fixture([original], [missing], [{}]))).rejects.toThrow()
    await expect(check(fixture([rally()], [Object.assign(rally(), { reviewed: true })], [{}]))).rejects.toThrow()
    await expect(check(fixture([revised], [original], [{}]))).rejects.toThrow()
  })
  it('accepts a retimed last stroke with each earlier replacement documented', async () => {
    await expect(check(retimed())).resolves.toHaveLength(1)
  })
  it('rejects undeclared changes, changed serves, late or extra strokes and invalid retiming evidence', async () => {
    for (const edit of [
      (p: ReturnType<typeof retimed>) => { p.c.points[0].contacts[0].t = 1.2 },
      (p: ReturnType<typeof retimed>) => { p.c.points[0].contacts[2].t = 10 },
      (p: ReturnType<typeof retimed>) => { p.c.points[0].contacts[2].t = 5 },
      (p: ReturnType<typeof retimed>) => { p.c.points[0].contacts.push(shot(9, 1)) },
      (p: ReturnType<typeof retimed>) => { p.c.points[0].ending.secondLook = 'other' },
      (p: ReturnType<typeof retimed>) => { p.c.revision.changes[0].endExtension.replacements = [] },
      (p: ReturnType<typeof retimed>) => { p.c.revision.changes[0].endExtension.replacements[0].evidence = '' },
      (p: ReturnType<typeof retimed>) => { p.c.revision.changes[0].endExtension.mode = 'other' },
    ]) {
      const bad = structuredClone(retimed())
      edit(bad)
      await expect(check(bad)).rejects.toThrow()
    }
  })
  it('allows one adjacent, documented transposition with a single changed intermediate score', async () => {
    await expect(check(transposed())).resolves.toHaveLength(1)
  })
  it('rejects incomplete or undocumented transpositions and changes to locked fields', async () => {
    for (const edit of [
      (p: ReturnType<typeof transposed>) => { p.c.revision.changes.pop() },
      (p: ReturnType<typeof transposed>) => { p.c.revision.changes[1].point = 3 },
      (p: ReturnType<typeof transposed>) => { p.c.revision.changes[0].winnerCorrection.before = 'b' },
      (p: ReturnType<typeof transposed>) => { p.c.points[1].ending.secondLook = 'other' },
      (p: ReturnType<typeof transposed>) => { p.c.points[0].server = 1 },
      (p: ReturnType<typeof transposed>) => { p.c.points[1].start = 8 },
    ]) {
      const bad = structuredClone(transposed())
      edit(bad)
      await expect(check(bad)).rejects.toThrow()
    }
  })
  it('rejects any divergence after the score is meant to rejoin', async () => {
    replay.mockReset().mockReturnValueOnce(scores('15–0')).mockReturnValue(scores('0–15', '0–30'))
    await expect(check(transposed())).rejects.toThrow()
  })
})
