// LabVision Ultra 1.2 · Pure replay of the local rules using the deployed scoring engine.
import assert from 'node:assert/strict'
const overheads = new Set(['smash', 'vibora', 'bandeja', 'gancho', 'rulo'])
const attempts = new Set(['power', 'soft', 'x3'])
const note = (v) => typeof v === 'string' && v.trim().length > 0
const rate = (n, d) => (d ? n / d : null)
export function review(chart, plan) {
  assert(plan.parentRunId === chart.runId && note(chart.runId), 'Wrong chart')
  assert(
    note(plan.runId) && plan.runId !== chart.runId && note(plan.reason),
    'New review ID and reason required'
  )
  assert(['pre-freeze', 'post-benchmark'].includes(plan.stage))
  if (plan.stage === 'post-benchmark') assert.match(plan.parentDigest ?? '', /^[a-f0-9]{64}$/)
  const changes = new Map()
  for (const a of plan.decisions) {
    const key = a.point + '/' + a.stroke
    const c = chart.points[a.point - 1]?.contacts[a.stroke - 1]
    assert(
      Number.isInteger(a.point) &&
        Number.isInteger(a.stroke) &&
        c &&
        overheads.has(c.shot) &&
        c.t === a.t &&
        c.player === a.player,
      'Check contact ' + key
    )
    assert(!changes.has(key), 'Duplicate contact ' + key)
    assert(
      attempts.has(a.call) || a.call === 'pending' || (overheads.has(a.call) && a.call !== 'smash'),
      'Invalid call ' + key
    )
    assert(note(a.swing) && note(a.flight), 'Describe mechanics and ball flight ' + key)
    if (a.call === 'soft')
      assert(
        note(a.replay) && note(a.reducedPace) && note(a.alternative),
        'Soft smash needs replay, reduced pace and alternative evidence ' + key
      )
    changes.set(key, a)
  }
  const rows = []
  chart.points.forEach((p, i) => {
    const contacts = p.contacts
    if (p.outcome === 'winner')
      assert(
        contacts.length && (p.player == null || p.player === contacts.at(-1).player),
        'Check winner ' + (i + 1)
      )
    contacts.forEach((c, j) => {
      const point = i + 1,
        stroke = j + 1,
        raw = c.shot
      const decision = changes.get(point + '/' + stroke)
      const call = decision?.call ?? (raw === 'smash' ? 'pending' : raw)
      const smash = attempts.has(call),
        pending = call === 'pending',
        overhead = overheads.has(raw)
      const last = j === contacts.length - 1,
        winner = last && p.outcome === 'winner'
      const nextError = j === contacts.length - 2 && ['forced', 'unforced'].includes(p.outcome)
      rows.push({
        point,
        stroke,
        t: c.t,
        player: c.player,
        raw,
        rawType: c.smashType ?? null,
        call,
        overhead,
        pending,
        smash,
        winner,
        smashWinner: smash && winner,
        immediateError: smash && nextError,
        rawImmediateError: raw === 'smash' && nextError,
      })
    })
  })
  function totals(list) {
    const n = (fn) => list.filter(fn).length
    const attempts = n((r) => r.smash),
      w = n((r) => r.smashWinner),
      e = n((r) => r.immediateError)
    return {
      winners: n((r) => r.winner),
      overheads: n((r) => r.overhead),
      overheadWinners: n((r) => r.overhead && r.winner),
      rawAttempts: n((r) => r.raw === 'smash'),
      rawSmashWinners: n((r) => r.raw === 'smash' && r.winner),
      rawImmediateErrors: n((r) => r.rawImmediateError),
      attempts,
      smashWinners: w,
      immediateErrors: e,
      pending: n((r) => r.pending),
      pendingWinners: n((r) => r.pending && r.winner),
      winnerRate: rate(w, attempts),
      effectiveness: rate(w + e, attempts),
    }
  }
  const keys = Array.isArray(chart.players) ? chart.players.map((_, i) => i) : Object.keys(chart.players)
  assert(
    rows.every((r) => keys.includes(r.player)),
    'Unknown player'
  )
  return {
    ...plan,
    reviewVersion: 1,
    localOnly: true,
    totals: totals(rows),
    players: Object.fromEntries(keys.map((k) => [k, totals(rows.filter((r) => r.player === k))])),
    overheads: rows.filter((r) => r.overhead),
    winners: rows.filter((r) => r.winner),
  }
}
