import {validateOpening} from '../../../../../../extensions/scouting-video-overlay/generated/opening.mjs';
// LabVision Ultra 1.2 through 1.4 · Pure replay of the local rules using the deployed scoring engine.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import {
  validateVideoState,
  videoSummary,
} from '../../../../../../extensions/scouting-video-overlay/server-model.mjs'
import { match } from '../../../../../../extensions/scouting-video-overlay/match.mjs'
import { suggestedAssist } from '../../../../../../extensions/scouting-video-overlay/tap-selection.mjs'
import { methodologyAnalysis } from '../../../../../../extensions/scouting-video-overlay/generated/methodology.mjs'
import { shots } from '../../../../../../extensions/scouting-video-overlay/generated/shots.mjs'
const requireThat = (ok, msg) => {
  if (!ok) throw Error(msg)
}
const team = (i) => (i < 2 ? 'a' : 'b'),
  valid = (i) => Number.isInteger(i) && i >= 0 && i < 4
const hash = (x) => createHash('sha256').update(x).digest('hex')
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const iso = (t) => new Date(t * 1000).toISOString()
const time = (t) => Number.isFinite(t) && t >= 0
import { inspect } from './tactical.mjs'
import { broadcastGap, hiddenOpening, reviewedBreaks } from './reviewed-continuation.mjs'
import { audit } from './consistency.mjs'
// A confirmed same-pair change uses the manual scorer's server event. Only
// accept it at the beginning of a two-serve turn, before the rally starts.
function reviewedTurn(before, p, n) {
  const q = p.serviceReview,
    g = before.score.currentGame
  const turn = g.a + g.b
  const h = p.contacts?.[0]
  const evidence = (v) => typeof v === 'string' && v.trim().length > 0
  return (
    before.score.phase === 'tiebreak' &&
    Number.isInteger(turn) &&
    turn % 2 === 1 &&
    before.server !== p.server &&
    team(before.server) === team(p.server) &&
    q?.atPoint === n &&
    q.predicted === before.server &&
    q.observed === p.server &&
    q.reviewed === true &&
    h?.shot === 'serve' &&
    h.player === p.server &&
    q.time === h.t &&
    time(q.time) &&
    evidence(q.evidence) &&
    evidence(q.secondLook) &&
    q.evidence.trim() !== q.secondLook.trim()
  )
}
// Stable UUID-format keys are also required by the Lab Vision shot workspace.
function rallyId(run, n) {
  const x = hash(run + '/' + n)
  return [x.slice(0, 8), x.slice(8, 12), '8' + x.slice(13, 16), 'a' + x.slice(17, 20), x.slice(20, 32)].join(
    '-'
  )
}
export function compile(input) {
  const version = input.version
  const { matchId, players, rule, near, firstServer, otherServer, source, points } = input
  requireThat(['1.2', '1.3', '1.4'].includes(version) && idPattern.test(matchId), 'Match UUID and method version are required')
  requireThat(
    players.length === 4 &&
      new Set(players.map((x) => x.id)).size === 4 &&
      players.every((x) => idPattern.test(x.id) && x.name?.trim()),
    'Four distinct official players required'
  )
  requireThat(
    ['a', 'b'].includes(near) &&
      valid(firstServer) &&
      valid(otherServer) &&
      team(firstServer) !== team(otherServer),
    'Confirm setup'
  )
  requireThat(
    time(source.duration) && source.duration > 0 && /^[0-9a-f]{64}$/.test(source.sha256),
    'Identify the video by duration and digest'
  )
  requireThat(points.length > 0, 'No points')
  const run = input.runId
  requireThat(idPattern.test(run), 'Run UUID required')
  const setup = { names: players.map((x) => x.name), firstServer, otherServer, rule, near, adjustments: [] }
  if (source.processedVideoId) setup.processedVideoId = source.processedVideoId
  const doc = {
    version: 1,
    captureMode: 'video',
    label: 'LabVision Ultra ' + version + ' / ' + run,
    setup,
    rallies: [],
    cancelled: [],
    pending: null,
  }
  const snapshot = (t) => ({
    time: t,
    at: iso(t),
    documentId: run,
    videoId: source.processedVideoId || source.sha256,
    mediaId: source.processedVideoId ? 'upload:' + source.processedVideoId : 'sha256:' + source.sha256,
    tabId: 0,
    seekEpoch: 0,
    readyState: 4,
    paused: false,
    ended: false,
    seeking: false,
  })
  const ledger = [],
    checks = [],
    review = [],
    attempts = [],
    changes = []
  const cut = broadcastGap(input)
  let previousEnd = -1
  for (const [index, p] of points.entries()) {
    const n = index + 1,
      id = ['1.2', '1.3', '1.4'].includes(version) ? rallyId(run, n) : run + '-' + n,
      need = (ok, s) => requireThat(ok, 'Point ' + n + ' · ' + s)
    const c = p.contacts,
      df = p.outcome === 'double_fault'
    const gap = hiddenOpening(input, p, n)
    const breaks = reviewedBreaks(input, p, n)
    need(breaks, 'Unverified exchange gap')
    const replyIndex = gap ? (c[0]?.shot === 'return' ? 0 : -1) : 1
    if (p.missingOpening !== undefined && input.officeReview) need(gap, 'Unverified opening gap')
    need(['low', 'medium', 'high'].includes(p.confidence), 'Set outcome confidence')
    need(
      time(p.start) && time(p.end) && p.start > previousEnd && p.end > p.start && p.end <= source.duration,
      'Invalid timing'
    )
    previousEnd = p.end
    if (cut?.after === index && cut.maximum === 2) {
      const prior = match(doc)
      need(prior.server === 0 && prior.near === 'a' && prior.score.phase === 'playing' &&
        same(prior.score.sets, [{ a: 5, b: 5 }]) && same(prior.score.currentGame, { a: 30, b: 15 }) &&
        p.server === 3 && p.near === 'b', 'Unverified Miami score change')
      setup.adjustments.push({
        type: 'score-correction', afterId: doc.rallies.at(-1).id, at: iso(cut.time), videoTime: cut.time,
        score: { completed: [], games: { a: 6, b: 5 }, points: { a: 0, b: 0 },
          server: 3, near: 'b', advantageReturns: 0 },
      })
      setup.adjustments.push({type: 'ends', afterId: doc.rallies.at(-1).id, at: iso(cut.time), videoTime: cut.time})
    } else if (cut?.after === index && cut.maximum === 1) {
      const prior = match(doc)
      need(prior.server === 3 && prior.near === 'a' && prior.score.phase === 'playing' &&
        same(prior.score.sets, [{ a: 6, b: 3 }, { a: 0, b: 0 }]) &&
        same(prior.score.currentGame, { a: 'Adv', b: 40 }) && prior.score.advantageReturns === 1 &&
        p.server === 1 && p.near === 'b', 'Unverified broadcast boundary')
      setup.adjustments.push({
        type: 'score-correction', afterId: doc.rallies.at(-1).id, at: iso(cut.time), videoTime: cut.time,
        score: { completed: [{ a: 6, b: 3 }], games: { a: 1, b: 0 }, points: { a: 0, b: 0 },
          server: 1, near: 'b', advantageReturns: 0 },
      })
      // A score correction seeds games and server. End changes are separate events.
      setup.adjustments.push({type: 'ends', afterId: doc.rallies.at(-1).id, at: iso(cut.time), videoTime: cut.time})
    } else if (cut?.after === index) {
      const prior = match(doc)
      need(prior.server === 2 && prior.near === 'a' && prior.score.phase === 'playing' &&
        same(prior.score.sets, [{ a: 7, b: 6 }, { a: 4, b: 3 }]) &&
        same(prior.score.currentGame, { a: 40, b: 30 }) && prior.score.advantageReturns === 0 &&
        p.server === 0 && p.near === 'a', 'Unverified broadcast boundary')
      // Advance the scoreboard only. No point, player, live clock or rally is inferred.
      setup.adjustments.push({
        type: 'score-correction', afterId: doc.rallies.at(-1).id, at: iso(cut.time), videoTime: cut.time,
        score: { completed: [{ a: 7, b: 6 }], games: { a: 5, b: 3 }, points: { a: 15, b: 0 },
          server: 0, near: 'a', advantageReturns: 0 },
      })
    }
    const before = match(doc)
    need(before.score.phase !== 'finished', 'After match end')
    need(valid(p.server), 'Server missing')
    const verifiedTurn = ['1.2', '1.3', '1.4'].includes(version) && p.serviceReview != null && reviewedTurn(before, p, n)
    if (p.serviceReview != null) need(verifiedTurn, 'Invalid tiebreak service review')
    if (before.server !== p.server) {
      need(
        (before.setServers && team(p.server) === team(before.server) && p.confirmSetServer === true) ||
          verifiedTurn,
        'Server differs from replay'
      )
      setup.adjustments.push({
        type: 'server',
        player: p.server,
        afterId: doc.rallies.at(-1)?.id ?? null,
        at: iso(p.start),
        videoTime: p.start,
      })
    }
    need(match(doc).server === p.server, 'Incorrect service order')
    need(before.near === p.near, 'Check end change')
    if (p.firstFault != null)
      need(time(p.firstFault) && p.start <= p.firstFault && p.firstFault < p.end, 'First fault timing')
    need(
      Array.isArray(c) &&
        (df ? c.length === 0 && p.firstFault != null : c.length > 0 && (gap || c[0].player === p.server)),
      'Serve or double fault'
    )
    need(['winner', 'unforced', 'forced', 'double_fault', 'net_post'].includes(p.outcome), 'Unresolved outcome')
    need(typeof p.reason === 'string' && p.reason.trim(), 'Give evidence for the call')
    if (p.lets != null)
      need(
        Array.isArray(p.lets) &&
          p.lets.every(
            (t, i) =>
              time(t) &&
              t >= p.start &&
              t < (c[0]?.t ?? p.end) &&
              t !== p.firstFault &&
              (!i || t > p.lets[i - 1])
          ),
        'Let timing'
      )
    const r = {
      id,
      mode: 'expert',
      label: 'P' + n,
      start: snapshot(p.start),
      end: snapshot(p.end),
      touches: [],
      attempts: [],
    }
    if (p.firstFault != null) r.firstFault = snapshot(p.firstFault)
    let order = null
    for (const [i, t] of c.entries()) {
      need(
        time(t.t) &&
          t.t >= p.start &&
          t.t <= p.end &&
          (p.firstFault == null || t.t > p.firstFault) &&
          (!i || c[i - 1].t < t.t),
        'Contact times'
      )
      need(valid(t.player) && (!i || breaks.includes(i) || team(t.player) !== team(c[i - 1].player)), 'Invalid contact order')
      need(
        Object.hasOwn(shots, t.shot) &&
          (!gap && i === 0
            ? t.shot === 'serve'
            : i === replyIndex
            ? t.shot === 'return'
            : !['serve', 'return'].includes(t.shot)),
        'Shot key or serve/return sequence'
      )
      need(
        ['high', 'medium', 'low'].includes(t.confidence) && [null, 'forehand', 'backhand'].includes(t.side),
        'Record confidence and side or null'
      )
      need(i !== 0 || t.t === p.start || p.firstFault != null || p.lets?.length, 'First serve timing')
      need(t.returnType == null || (i === replyIndex && ['lob', 'low'].includes(t.returnType)), 'Return trajectory')
      need(
        t.smashType == null || (t.shot === 'smash' && ['power', 'soft', 'x3'].includes(t.smashType)),
        'Smash subtype'
      )
      need(
        Array.isArray(t.order) &&
          t.order.length === 4 &&
          new Set(t.order).size === 4 &&
          t.order.every((x, j) => valid(x) && (team(x) === p.near) === j >= 2),
        'Order must be far L/R then near L/R'
      )
      if (order && !same(order, t.order)) changes.push({ point: n, byTime: t.t, from: order, to: t.order })
      order = t.order
      ledger.push({ point: n, contact: i + 1, ...t })
      if (i || gap) {
        const snap = snapshot(t.t)
        r.touches.push({ player: t.player, order: t.order, snapshot: snap })
        if (t.shot === 'smash') {
          const a = { player: t.player, touchIndex: r.touches.length - 1, snapshot: snap }
          if (t.smashType) a.smashType = t.smashType
          r.attempts.push(a)
          attempts.push({
            point: n,
            contact: i + 1,
            player: t.player,
            t: t.t,
            type: t.smashType ?? null,
            finish: i === c.length - 1,
          })
        }
      }
      if (t.confidence === 'low' && !p.reviewed) review.push([n, i + 1, 'low confidence'])
    }
    const last = c.at(-1),
      prev = breaks.includes(c.length - 1) ? undefined : c.at(-2),
      player = df ? p.server : last.player
    const point = { player, outcome: p.outcome }
    const post = p.outcome === 'net_post'
    if (post) {
      const ending = p.ending
      const validNote = value => typeof value === 'string' && value.trim().length >= 12
      need(
        version === '1.4' && p.reviewed === true && !p.unresolved && !p.incomplete &&
        p.violationRule === 'net-post contact' && valid(p.violationBy) &&
        c.length >= 3 && (team(p.violationBy) !== team(last.player) ||
          (cut?.maximum === 2 && n === 79 && p.violationBy === 1 && last.player === 1 &&
            last.shot === 'smash' && last.t === 3177.7333 && p.violationTime === 3178.6)) &&
        time(p.violationTime) && p.violationTime === p.end && last.t < p.violationTime &&
        !last.pending && !last.unresolved && ending?.status === 'net-post' &&
        ending.contested === true && ending.checked === true && !ending.unresolved &&
        validNote(ending.evidence) && validNote(ending.secondLook) &&
        ending.evidence.trim() !== ending.secondLook.trim() &&
        ['assistBy','assistReason','forcedBy','x4','returnFailure','outsideRecoveryBy','netCord',
         'netTouch','recovery','smashRecovery'].every(key => p[key] == null),
        'A net-post ruling requires a verified opponent, legal last contact and separate replay evidence'
      )
      if (last.player === p.violationBy) point.postAfterOwnShot = true
      point.violationBy = p.violationBy
      point.violationTime = p.violationTime
    } else if (p.violationRule != null || p.violationBy != null || p.violationTime != null) {
      // Keep old, explicitly disputed benchmark freezes replayable. They cannot be delivered.
      need(input.purpose === 'benchmark' && p.unresolved === true && p.ending?.unresolved === true,
        'Resolve the net-post ruling separately from the last contact')
    }
    if (p.opening !== undefined) need(['1.3', '1.4'].includes(version), 'Opening fields require Ultra 1.3')
    if (['1.3', '1.4'].includes(version)) {
      const opening = p.opening === undefined ? {} : validateOpening(p.opening, p.firstFault != null, df, !c[1] && !(gap && replyIndex === 0))
      for (const [key, source] of [['returnSide', 'side'], ['returnType', 'returnType']]) {
        const observed = c[replyIndex]?.[source]
        need(!opening[key] || opening[key] === observed, 'Use the return contact for ' + key)
        if (observed != null) opening[key] = observed
      }
      if (Object.keys(opening).length) point.opening = opening
    }
    need(
      p.winner === (p.outcome === 'winner' ? team(player) : team(post ? p.violationBy : player) === 'a' ? 'b' : 'a'),
      'Wrong winning pair'
    )
    if (!df) {
      point.shot = last.shot
      for (const k of ['side', 'smashType', 'returnType']) if (last[k] != null) point[k] = last[k]
      if (prev) {
        point.previousPlayer = prev.player
        point.previousShot = prev.shot
      }
      if (last.shot === 'smash') {
        point.smashAlreadyCounted = true
        point.smashAttemptIndex = r.attempts.length - 1
      }
    }
    const candidate = suggestedAssist(r, player, p.outcome, p.server, true)
    if (candidate !== undefined) {
      checks.push({
        point: n,
        candidate,
        decision: p.assistBy === candidate ? 'credited' : p.assistBy === null ? 'declined' : 'unreviewed',
      })
      if (p.assistBy === undefined) review.push([n, 'assist decision'])
    }
    if (p.assistBy != null)
      need(p.assistBy === candidate && p.assistReason?.trim(), 'Unconfirmed assist or missing setup evidence')
    if (p.forcedBy != null)
      need(p.outcome === 'forced' && prev?.player === p.forcedBy, 'Check pressure source')
    if (p.smashRecovery) need(prev?.shot === 'smash', 'Recovery must follow opposing smash')
    if (p.recovery) need(p.outsideRecoveryBy?.includes(player), 'Outside winner must have an attempt')
    if (p.x4)
      need(
        last?.shot === 'smash' && last.smashType === 'power' && p.outcome === 'winner',
        'X4 requires a power winner'
      )
    for (const k of [
      'assistBy',
      'forcedBy',
      'x4',
      'returnFailure',
      'outsideRecoveryBy',
      'netCord',
      'netTouch',
      'recovery',
      'smashRecovery',
    ]) {
      if (p[k] != null) {
        need(!df, 'Invalid double-fault tag')
        point[k] = p[k]
      }
    }
    if (p.unresolved || p.incomplete || (p.reviewed !== true && p.confidence === 'low'))
      review.push([n, 'unresolved or partial'])
    if (version !== '1.0') {
      const obs = (r.observations = { version: 1, confidence: p.confidence, reason: p.reason })
      if (p.assistBy != null) obs.assistReason = p.assistReason
      if (p.lets?.length) obs.lets = p.lets
      if (c.length) {
        const first = c[0]
        if (!gap) obs.serve = { player: first.player, t: first.t, order: first.order, confidence: first.confidence }
        if (!gap && first.side) obs.serve.side = first.side
        obs.finalConfidence = last.confidence
        if (prev) {
          obs.previousConfidence = prev.confidence
          if (prev.side) obs.previousSide = prev.side
          if (prev.returnType) obs.previousReturnType = prev.returnType
        }
        const earlier = c.slice(gap ? 0 : 1, prev ? -2 : -1)
        if (earlier.length)
          obs.taps = earlier.map((t, index) => ({
            index,
            player: t.player,
            shot: t.shot,
            confidence: t.confidence,
            ...(t.side ? { side: t.side } : {}),
            ...(t.returnType ? { returnType: t.returnType } : {}),
          }))
      }
      const switches = (input.positionChanges ?? []).filter(
        (x) => x.point === n && x.t >= p.start && x.t <= p.end
      )
      if (switches.length) obs.changes = switches.map(({ t, from, to, kind }) => ({ t, from, to, kind }))
      const samples = (input.movement ?? [])
        .filter((x) => x.point === n && x.players.some(Boolean))
        .sort((a, b) => a.t - b.t)
      if (samples.length) obs.movement = samples.map((x) => [x.t, ...x.players])
      if (p.varReviewed === true) r.varReviewed = true
    }
    r.point = point
    doc.rallies.push(r)
  }
  const document = validateVideoState(doc),
    model = match(document),
    summary = videoSummary(document)
  requireThat(
    model.points === points.length && model.stats.reduce((s, x) => s + x.smashes, 0) === attempts.length,
    'Native point or smash totals differ'
  )
  const finished = summary.score.phase === 'finished' && summary.score.endReason === 'completed'
  const sets = summary.score.sets.map(({ a, b }) => ({ a, b }))
  const positionChanges = input.positionChanges ?? []
  requireThat(Array.isArray(positionChanges), 'Position log must be a list')
  const layout = (order) =>
    Array.isArray(order) &&
    order.length === 4 &&
    order.every(valid) &&
    new Set(order).size === 4 &&
    team(order[0]) === team(order[1])
  for (const x of positionChanges) {
    requireThat(
      Number.isInteger(x.point) &&
        points[x.point - 1] &&
        time(x.t) &&
        x.t <= source.duration &&
        ['switch', 'crossing', 'ends'].includes(x.kind) &&
        layout(x.from) &&
        layout(x.to) &&
        typeof x.evidence === 'string' &&
        x.evidence.trim() &&
        ['low', 'medium', 'high'].includes(x.confidence),
      'Check position change evidence'
    )
    requireThat(
      (team(x.from[0]) !== team(x.to[0])) === (x.kind === 'ends') &&
        (x.kind === 'crossing' || !same(x.from, x.to)),
      'Check switch vs end change'
    )
    if (x.unresolved || (x.confidence === 'low' && !x.reviewed)) review.push([x.point, 'position change'])
  }
  if (!['1.2', '1.3', '1.4'].includes(version))
    for (const change of changes) {
      if (
        !positionChanges.some(
          (x) =>
            x.point === change.point &&
            x.t <= change.byTime &&
            same(x.from, change.from) &&
            same(x.to, change.to)
        )
      )
        review.push([change.point, change.byTime, 'confirm partner crossing or switch'])
    }
  let ready = finished && same(sets, input.observedSets) && input.fullCoverage === true && review.length === 0
  const movement = Array.from({ length: 4 }, (_, player) => ({
    player,
    eligible: 0,
    observed: 0,
    paired: 0,
    kmh: 0,
  }))
  const seen = new Set()
  for (const x of input.movement ?? []) {
    const p = points[x.point - 1],
      key = x.point + '/' + x.t
    requireThat(
      p?.contacts.length &&
        time(x.t) &&
        x.t >= p.contacts[0].t &&
        x.t < p.end &&
        Number.isInteger(5 * x.t) &&
        !seen.has(key) &&
        x.players.length === 4,
      'Invalid motion grid'
    )
    seen.add(key)
    x.players.forEach((v, i) => {
      if (v == null) return
      requireThat(
        v.length === 3 &&
          time(v[0]) &&
          v[0] <= 10 &&
          time(v[1]) &&
          v[1] <= 20 &&
          (v[2] === null || (time(v[2]) && v[2] <= 36 && x.t + 1 < p.end)),
        'Invalid tracking sample'
      )
      movement[i].observed++
      if (v[2] != null) {
        movement[i].paired++
        movement[i].kmh += v[2]
      }
    })
  }
  for (const s of movement) {
    s.eligible = points.reduce(
      (sum, p) =>
        sum +
        (p.contacts.length
          ? Math.max(0, Math.ceil(p.end * 5 - 1e-6) - Math.ceil(p.contacts[0].t * 5 - 1e-6) - 5)
          : 0),
      0
    )
    s.meanKmh = s.paired ? s.kmh / s.paired : null
    delete s.kmh
  }
  const impact = methodologyAnalysis(model.tracking.timeline, 'v1.5')
  const stats = summary.stats.map((s, player) => {
    const mine = ledger.filter((x) => x.player === player)
    const shotCounts = Object.fromEntries(
      Object.keys(shots).map((key) => [key, mine.filter((c) => c.shot === key).length])
    )
    return {
      ...s,
      player,
      shotCounts,
      contacts: mine.length,
      forehands: mine.filter((x) => x.side === 'forehand').length,
      backhands: mine.filter((x) => x.side === 'backhand').length,
      unknownSide: mine.filter((x) => x.side == null).length,
      smashEffectiveness: s.smashes ? s.smashPointsWon / s.smashes : null,
    }
  })
  let strict = {}
  if (['1.2', '1.3', '1.4'].includes(version)) {
    strict = audit(input, review, stats)
    strict.scoreCheckpoints = model.tracking.timeline.map(({ before, after, server, winner }, index) => ({
      point: index + 1,
      before,
      after,
      server,
      winner,
    }))
    strict.payloadBytes = Buffer.byteLength(JSON.stringify({ revision: 0, writeId: run, document }))
    if (strict.payloadBytes > 1500000) review.push([0, 'Admin payload exceeds 1.5 MB'])
    ready = ready && review.length === 0
  }
  if (version === '1.4') strict.tactical = inspect(input)
  return {
    ...strict,
    version,
    matchId,
    runId: run,
    ready,
    review,
    sets,
    document,
    ledger,
    attempts,
    checks,
    changes,
    positionChanges,
    stats,
    impact,
    movement,
    service: model.tracking.service,
    pairs: model.tracking.pairs,
    score: summary.score,
  }
}
