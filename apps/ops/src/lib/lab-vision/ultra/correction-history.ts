import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { researchParent, ResearchError, type replayResearch } from './research'

type Report = ReturnType<typeof replayResearch>
type Point = Report['c']['points'][number]
type Change = {
  point: number
  ruling: string
  from: unknown
  to: unknown
  keepFlag: boolean
  reviewedContacts: number[]
}
type Revision = {
  number: number
  parent: string
  parentFreeze: string
  history: string
  changes: Change[]
}
type Lineage = { postBenchmark?: boolean; revision?: Revision; parentRunId?: string }
const hex = /^[a-f0-9]{64}$/
// Same point-level fields as the revision tool. In particular server, winner,
// point times, side changes and scoring checkpoints must survive a correction.
const editable = new Set([
  'contacts', 'outcome', 'reason', 'ending', 'confidence', 'assistBy', 'assistReason', 'forcedBy',
  'opening', 'firstFault', 'lets', 'returnFailure', 'outsideRecoveryBy', 'netCord', 'netTouch',
  'x4', 'recovery', 'smashRecovery', 'unresolved',
])
const fixed = (p: Point) => Object.fromEntries(Object.entries(p).filter(([key]) => !editable.has(key)))

// This is only the envelope check. The archived server records must independently
// prove every change before either preview or publication can succeed.
export function reviewedDelivery(c: Lineage & { delivery?: { parent?: unknown } }, modern: boolean) {
  if (!c.postBenchmark) return !c.revision && !c.parentRunId
  return modern && c.postBenchmark === true && !!c.delivery?.parent && !!c.parentRunId &&
    !!c.revision && Number.isSafeInteger(c.revision.number) && c.revision.number >= 2 &&
    hex.test(c.revision.parent) && hex.test(c.revision.parentFreeze) &&
    Array.isArray(c.revision.changes) && c.revision.changes.length > 0
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new ResearchError('Check the reviewed corrections and their original frozen versions.')
}

function call(p: Point) {
  const hit = p.contacts.at(-1)
  check(hit)
  return {
    player: hit.player, shot: hit.shot, outcome: p.outcome, contacts: p.contacts.length,
    assist: p.assistBy ?? null, creator: p.forcedBy ?? null,
  }
}

function verifyChange(before: Point, after: Point, edit: Change, held: boolean) {
  check(before && after && !same(before, after) && typeof edit.ruling === 'string' && edit.ruling.trim())
  check(same(edit.from, call(before)) && same(edit.to, call(after)))
  check(same(fixed(before), fixed(after)) && edit.keepFlag === held)
  check(after.ending.checked && !after.ending.unresolved)
  const pending = before.contacts.flatMap((h, i) => h.pending || h.unresolved ? [i + 1] : [])
  if (held) {
    check(pending.length && same(before.contacts, after.contacts) && same(edit.from, edit.to))
  } else {
    check(!after.unresolved &&
      after.contacts.every(hit => !hit.pending && !hit.unresolved))
  }
  check(same(edit.reviewedContacts, held ? [] : pending))
}

export async function verifiedHistory(current: Report) {
  const archive: { raw: string; index: string; decisions?: string }[] = []
  const seen = new Set<string>()
  let child = current
  for (;;) {
    const c = child.c as Report['c'] & Lineage
    const revision = c.revision
    check(c.fullCoverage && !child.summary.provisional && !('delivery' in c) && !('benchmark' in c && c.benchmark))
    check(same(revision, (child.b as { revision?: Revision }).revision))
    if (!revision) {
      check(!c.postBenchmark && !c.parentRunId)
      return archive.reverse()
    }
    check(c.postBenchmark === true && c.parentRunId && Number.isSafeInteger(revision.number) &&
      revision.number >= 2 && hex.test(revision.parent) && !seen.has(revision.parent))
    seen.add(revision.parent)
    const { prior, ...record } = await researchParent(c.matchId, revision.parent)
    const old = prior.c as Report['c'] & Lineage
    check(old.runId === c.parentRunId && old.runId !== c.runId && prior.summary.freeze === revision.parentFreeze &&
      prior.summary.digest === revision.parent && revision.number === (old.revision?.number ?? 1) + 1)
    check(same(c, { ...old, runId: c.runId, parentRunId: old.runId, postBenchmark: true, revision, points: c.points }))
    check(same(prior.b.reviews, child.b.reviews) && same(prior.b.stoppages, child.b.stoppages))
    if (prior.b.held.length) {
      check(record.decisions)
      const { revisionLock, previousTag, ...log } = JSON.parse(record.decisions)
      check(revisionLock === child.summary.digest && log.freeze === prior.summary.freeze &&
        previousTag === revision.history && Array.isArray(log.events))
      check(previousTag === 'empty' ? !log.events.length :
        previousTag === createHash('sha256').update(JSON.stringify(log)).digest('hex'))
    } else {
      check(!record.decisions && revision.history === 'empty')
    }
    check(Array.isArray(revision.changes) && revision.changes.length && old.points.length === c.points.length)
    const points = old.points.slice()
    const edited = new Set<number>()
    for (const edit of revision.changes) {
      const n = edit.point
      check(Number.isSafeInteger(n) && !edited.has(n) && !child.b.stoppages.includes(n))
      edited.add(n)
      verifyChange(old.points[n - 1], c.points[n - 1], edit, child.b.held.includes(n))
      points[n - 1] = c.points[n - 1]
    }
    check(same(points, c.points))
    archive.push(record)
    child = prior
  }
}
