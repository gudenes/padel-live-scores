// LabVision Ultra 1.2 · Pure replay of the local rules using the deployed scoring engine.
import { review } from './review-overheads.mjs'
import { isDeepStrictEqual as same } from 'node:util'
const note = (x) => typeof x === 'string' && x.trim().length > 0
const overheads = new Set(['smash', 'bandeja', 'vibora', 'rulo', 'gancho'])
const expected = { winner: 'no-reply', forced: 'contact', unforced: 'contact', double_fault: 'double-fault', net_post: 'net-post' }
// Evidence is observed by the video reviewer. The validator checks consistency, not intent or actual spin.
export function audit(chart, issues, stats) {
  const { points, runId, positionChanges = [] } = chart,
    decisions = [],
    boxes = []
  const flag = (n, label) => issues.push([n, label])
  if (!['first-report', 'benchmark'].includes(chart.purpose)) flag(0, 'Set purpose')
  let cursor = 0
  for (const w of chart.windows ?? []) {
    const counted = points.filter((p) => p.start >= w.start && p.start < w.end).length
    if (
      !Number.isFinite(w.end) ||
      w.start !== cursor ||
      w.end <= w.start ||
      w.end > chart.source.duration ||
      w.end - w.start > 600.001 ||
      w.count !== counted ||
      w.checked !== true ||
      w.gap
    )
      flag(0, 'Check timeline at ' + cursor)
    cursor = w.end
  }
  if (cursor !== chart.source.duration) flag(0, 'Unreviewed source interval from ' + cursor)
  let prior,
    prevEnd = -1
  const events = [...positionChanges].sort((a, b) => a.t - b.t)
  for (const [i, p] of points.entries()) {
    const n = i + 1,
      c = p.contacts,
      last = c.at(-1),
      ending = p.ending
    if (ending?.status !== expected[p.outcome] || !note(ending?.evidence) || ending?.unresolved)
      flag(n, 'Check last live contact or fault')
    if (ending?.contested && (!note(ending.secondLook) || ending.checked !== true))
      flag(n, 'Check contested touch on replay')
    if (
      ['forced', 'unforced'].includes(p.outcome) &&
      (!note(ending?.pressure) ||
        !['limited', 'manageable'].includes(ending?.playability) ||
        (p.outcome === 'forced') !== (ending.playability === 'limited'))
    )
      flag(n, 'Review time, balance and reach')
    if (p.outcome === 'forced' && p.forcedBy == null && !note(ending?.creatorUnknown))
      flag(n, 'Review pressure creator')
    if (p.x4 && !note(ending?.clearance)) flag(n, 'Confirm end-wall clearance')
    if (p.player != null && p.player !== (last?.player ?? p.server))
      flag(n, 'Final player differs from last contact')
    if (p.confidence === 'low' && !note(ending?.secondLook)) flag(n, 'Review ending evidence')
    if (
      (p.lets?.length && Math.min(...p.lets, p.firstFault ?? Infinity) !== p.start) ||
      (!p.lets?.length && p.firstFault != null && p.firstFault !== p.start)
    )
      flag(n, 'First service attempt must start the point')
    if (p.returnFailure === 'miss') flag(n, 'A missed swing cannot be logged as a return contact')
    if (p.outcome !== 'winner' && last?.shot === 'return' && !p.returnFailure) flag(n, 'Record failed return')
    const ev = events.filter((x) => x.point === n)
    let b = 0
    if (ev.some((x) => x.t <= prevEnd || x.t > p.end)) flag(n, 'Order event outside its interval')
    function advance(t) {
      while (b < ev.length && ev[b].t <= t) {
        const x = ev[b++]
        if (prior && !same(prior, x.from)) flag(n, 'Broken order at ' + x.t)
        prior = x.to
      }
    }
    for (const [j, h] of c.entries()) {
      advance(h.t)
      if (prior && !same(prior, h.order)) flag(n, 'Missing order change before stroke ' + (j + 1))
      prior = h.order
      boxes.push({
        point: n,
        stroke: j + 1,
        t: h.t,
        player: h.player,
        box: ['far-left', 'far-right', 'near-left', 'near-right'][h.order.indexOf(h.player)],
        shot: h.shot,
        side: h.side,
      })
      if (h.pending || h.unresolved || (h.confidence === 'low' && !note(h.secondLook)))
        flag(n, 'Unresolved contact ' + (j + 1))
      if (h.shot === 'other' && !note(h.note)) flag(n, 'Describe other stroke ' + (j + 1))
      if (!overheads.has(h.shot)) {
        if (h.overhead) flag(n, 'Overhead evidence on non-overhead ' + (j + 1))
        continue
      }
      const a = h.overhead
      const call = h.shot === 'smash' ? h.smashType : h.shot
      if (
        !call ||
        !a ||
        a.call !== call ||
        !note(a.swing) ||
        !note(a.flight) ||
        (call === 'soft' && ![a.replay, a.reducedPace, a.alternative].every(note))
      ) {
        flag(n, 'Review overhead ' + (j + 1))
        continue
      }
      decisions.push({ ...a, point: n, stroke: j + 1, t: h.t, player: h.player })
    }
    advance(p.end)
    prevEnd = p.end
  }
  const result = review(chart, {
    parentRunId: runId,
    runId: runId + '/review',
    reason: 'Strict review before sealing',
    stage: 'pre-freeze',
    decisions,
  })
  for (const s of stats) {
    const u = result.players[s.player]
    if (
      s.winners !== u.winners ||
      s.smashes !== u.attempts ||
      s.smashWinners !== u.smashWinners ||
      s.smashErrorsGenerated !== u.immediateErrors
    )
      flag(0, 'Reconcile reviewed and native counts for player ' + s.player)
  }
  return { boxes, overheadReview: result }
}
