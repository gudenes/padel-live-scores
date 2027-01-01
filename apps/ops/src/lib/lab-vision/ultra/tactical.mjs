// Pinned Ultra 1.4.0 metric registry digest. The server validates observations without reading local skill files.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
export const version = '1.4'
export const options = {
  contactXY: 'xy',
  contactHeight: ['below_waist', 'waist_to_shoulder', 'shoulder_to_head', 'overhead'],
  projectedLane: ['slot_0', 'slot_1', 'slot_2', 'slot_3', 'seam'],
  originLane: ['left', 'centre', 'right'],
  pathLane: ['left', 'centre', 'right'],
  destinationKind: ['bounce', 'interception', 'net', 'out', 'other'],
  destinationXY: 'xy',
  destinationLane: ['left', 'centre', 'right'],
  direction: ['parallel', 'middle', 'cross_court'],
  depth: ['short', 'medium', 'deep'],
  flight: ['low', 'lob'],
  lobHeight: ['low', 'medium', 'high'],
  lobEffect: ['intercepted', 'forced_back', 'passed', 'held_ground', 'failed'],
  glass: ['none', 'side', 'back', 'both'],
  pressure: ['comfortable', 'neutral', 'under_pressure', 'emergency'],
  balance: ['stable', 'moving_controlled', 'off_balance'],
  attack: ['yes', 'no'],
  smashReply: ['no_touch', 'failed_touch', 'legal_return'],
  ballSpeedKmh: 'range',
  footXY: 'xy',
}
export const defaults = {
  netM: 4,
  defenceM: 7,
  dwellS: 1,
  endWindowS: 0.5,
  pointCoverage: 0.7,
  maxGapS: 0.15,
  contactToleranceS: 0.05,
  seamHalfWidthM: 0.5,
  minReceiverSpacingM: 1,
  longRally: 13,
  agreementGoal: 0.9,
  coverageGoal: 0.9,
  positionToleranceM: 0.5,
}
export const profile = {
  version,
  revision: '1.4.0',
  fieldsSHA256: createHash('sha256').update(JSON.stringify(options)).digest('hex'),
  registrySHA256: '87734a23e1340e6aaba9f6faf38cfde71511b74c4a03e11c250a1452b217ec4e',
  defaults,
}
const validText = (x) => typeof x === 'string' && x.trim().length > 0
const isObject = (x) => x && typeof x === 'object' && !Array.isArray(x)
const code = (a, v) => a.includes(v)
import { hiddenOpening, untimedFault, reviewedBreaks, replayObservation } from './reviewed-continuation.mjs'
export function inspect(chart) {
  assert(isDeepStrictEqual(chart.measurementProfile, profile), 'Use the locked 1.4 measurement profile')
  const contactRows = [],
    attemptRows = [],
    pointRows = [],
    coverage = {},
    idSet = new Set()
  const makeId = (key, tag) => {
    const id = key ?? chart.runId + '/' + tag
    assert(validText(id) && !idSet.has(id), 'Duplicate or invalid event identity')
    idSet.add(id)
    return id
  }
  for (const [index, p] of chart.points.entries()) {
    const point = index + 1,
      pointId = makeId(p.pointId, 'p' + point),
      h = p.contacts
    const ids = h.map((x, j) => makeId(x.contactId, 'p' + point + '/c' + (j + 1)))
    const serverId = chart.players[p.server].id
    const source = chart.source.sha256
    const gap = hiddenOpening(chart, p, point)
    const breaks = reviewedBreaks(chart, p, point)
    assert(breaks, 'Invalid interruption')
    const hiddenFault = untimedFault(chart, p, point)
    const attempts = [
      ...(p.lets ?? []).map((t) => [t, 'let']),
      ...(p.firstFault != null ? [[p.firstFault, 'fault']] : []),
      ...(gap ? [] : [[h[0]?.t ?? p.end, h.length ? 'live' : 'double_fault']]),
    ].sort((a, b) => a[0] - b[0])
    for (const [k, [t, kind]] of attempts.entries()) {
      attemptRows.push({
        match: chart.matchId,
        source,
        pointId,
        serverId,
        id: makeId(null, 'p' + point + '/s' + (k + 1)),
        kind,
        timeKind: kind === 'double_fault' ? 'point_end' : 'chart_event',
        t,
        number: hiddenFault || kind === 'double_fault' || (p.firstFault != null && t > p.firstFault) ? 2 : 1,
        contactId: kind === 'live' ? ids[0] : null,
      })
    }
    pointRows.push({
      pointId,
      point,
      serverId,
      firstLive: gap ? null : h[0]?.t ?? null,
      lastContact: h.at(-1)?.t ?? null,
      end: p.end,
      liveContacts: h.length,
      winner: p.winner,
      outcome: p.outcome,
      firstAttempt: gap || hiddenFault ? p.lets?.[0] ?? p.firstFault ?? null : p.start,
      previousPoint: pointRows.at(-1)?.pointId ?? null,
    })
    for (const [j, x] of h.entries()) {
      const loc = 'Point ' + point + ' contact ' + (j + 1),
        v = x.research ?? {},
        last = j === h.length - 1,
        reply = breaks.includes(j + 1) ? undefined : h[j + 1]
      assert(isObject(v), loc + ' research object')
      const failed = last && ['forced', 'unforced'].includes(p.outcome)
      const isLob = x.shot === 'lob' || x.returnType === 'lob' || v.flight?.value === 'lob'
      const applicable = (k) =>
        k === 'smashReply'
          ? x.shot === 'smash'
          : k.startsWith('lob')
            ? isLob
            : k === 'depth'
              ? (gap || j > 0) && !failed && v.destinationKind?.value === 'bounce'
              : k === 'flight' || k === 'direction'
                ? gap || j > 0
                : true
      for (const [k, obs] of Object.entries(v)) {
        assert(Object.hasOwn(options, k) && isObject(obs), loc + ' unknown observation ' + k)
        assert(
          Object.keys(obs).every((key) =>
            [
              'value',
              'method',
              'confidence',
              'validation',
              'time',
              'note',
              'view',
              'uncertaintyM',
              'missing',
            ].includes(key),
          ),
          loc + ' unexpected metadata ' + k,
        )
        if (Object.hasOwn(obs, 'missing')) {
          assert(
            obs.value === undefined &&
              code(['occluded', 'cut', 'uncertain', 'not_applicable', 'unavailable'], obs.missing) &&
              validText(obs.note),
            loc + ' missing reason',
          )
          assert(
            !['pressure', 'balance', 'attack'].includes(k) || obs.missing !== 'not_applicable',
            loc + ' use uncertain or unavailable for applicable fields',
          )
          continue
        }
        assert(applicable(k), loc + ' inapplicable ' + k)
        assert(
          code(['video', 'estimate', 'calibrated'], obs.method) &&
            code(['high', 'medium', 'low'], obs.confidence) &&
            code(['unreviewed', 'reviewed', 'disputed'], obs.validation) &&
            validText(obs.view),
          loc + ' incomplete evidence ' + k,
        )
        assert(
          Number.isFinite(obs.time) && obs.time >= p.start && obs.time <= p.end,
          loc + ' invalid evidence time',
        )
        if (
          ['pressure', 'balance', 'contactXY', 'contactHeight', 'footXY', 'originLane', 'attack'].includes(k)
        )
          assert(Math.abs(obs.time - x.t) <= 0.15 + 1e-8, loc + ' require near-contact evidence')
        if (
          [
            'projectedLane',
            'pathLane',
            'direction',
            'depth',
            'destinationKind',
            'destinationLane',
            'destinationXY',
            'flight',
            'lobHeight',
            'lobEffect',
            'smashReply',
            'ballSpeedKmh',
          ].includes(k)
        ) {
          assert(
            obs.time >= x.t - 0.001 && obs.time <= (reply?.t ?? p.end) + 0.15,
            loc + ' evidence outside outgoing stroke',
          )
        }
        const value = obs.value
        if (options[k] === 'xy') {
          assert(
            Array.isArray(value) &&
              value.length === 2 &&
              value.every(Number.isFinite) &&
              value[0] >= 0 &&
              value[0] <= 10 &&
              value[1] >= 0 &&
              value[1] <= 20,
            loc + ' outside court',
          )
          assert(
            obs.method !== 'video' && Number.isFinite(obs.uncertaintyM) && obs.uncertaintyM > 0,
            loc + ' calibration or uncertainty required',
          )
          if (k === 'contactXY') assert(obs.method === 'estimate', loc + ' airborne contact is an estimate')
          if (k === 'destinationXY')
            assert(
              ['bounce', 'interception'].includes(v.destinationKind?.value) &&
                (v.destinationKind.value === 'bounce' || obs.method === 'estimate'),
              loc + ' no airborne floor projection',
            )
        } else if (options[k] === 'range') {
          assert(
            obs.method === 'estimate' &&
              Array.isArray(value) &&
              value.length === 2 &&
              value.every(Number.isFinite) &&
              value[0] >= 0 &&
              value[1] > value[0] &&
              validText(obs.note),
            loc + ' speed requires supported range',
          )
        } else assert(code(options[k], value), loc + ' invalid ' + k)
        if (obs.confidence === 'low' || obs.validation === 'disputed')
          assert(validText(obs.note), loc + ' explain uncertainty')
      }
      const val = (k) => v[k]?.value
      if (val('projectedLane')) {
        const lane = v.projectedLane
        assert(lane.method === 'estimate' && validText(lane.note), loc + ' explain projected lane')
        assert(
          lane.value === 'seam' || Number(lane.value.at(-1)) < 2 !== x.player < 2,
          loc + ' choose an opponent lane',
        )
      }
      if (val('flight') != null) {
        if (x.shot === 'return') assert.equal(val('flight'), x.returnType, loc + ' flight conflict')
        if (x.shot === 'lob') assert.equal(val('flight'), 'lob', loc + ' lob conflict')
      }
      if (x.shot === 'return')
        for (const [k, native] of [
          ['direction', 'returnDirection'],
          ['depth', 'returnDepth'],
        ]) {
          if (val(k) && p.opening?.[native])
            assert.equal(val(k), p.opening[native], loc + ' conflicts with opening')
        }
      if (val('destinationLane'))
        assert(
          ['bounce', 'interception'].includes(val('destinationKind')),
          loc + ' lane requires destination',
        )
      if (val('direction') && val('destinationLane')) {
        if (val('destinationLane') === 'centre')
          assert.equal(val('direction'), 'middle', loc + ' middle destination conflict')
        else {
          assert.notEqual(val('direction'), 'middle', loc + ' outside destination conflict')
          if (['left', 'right'].includes(val('originLane')))
            assert.equal(
              val('direction'),
              val('originLane') === val('destinationLane') ? 'parallel' : 'cross_court',
              loc + ' side mismatch',
            )
        }
      }
      if (val('direction'))
        assert(
          ['bounce', 'interception'].includes(val('destinationKind')),
          loc + ' direction requires destination',
        )
      if (val('destinationKind') === 'interception') assert(reply, loc + ' interception requires reply')
      if (val('smashReply')) {
        const nextFailed = j === h.length - 2 && ['unforced', 'forced'].includes(p.outcome)
        if (val('smashReply') === 'legal_return')
          assert(reply && !nextFailed, loc + ' illegal smash recovery')
        if (val('smashReply') === 'no_touch') assert(!reply && !failed, loc + ' no-touch conflict')
        if (val('smashReply') === 'failed_touch') assert(reply && nextFailed, loc + ' failed-touch conflict')
      }
      for (const k of Object.keys(options)) {
        if (!applicable(k)) continue
        const m = (coverage[k] ??= { eligible: 0, supported: 0, unresolved: 0, missing: 0, notApplicable: 0 })
        if (v[k]?.missing === 'not_applicable') {
          m.notApplicable++
          continue
        }
        m.eligible++
        if (!v[k] || v[k].missing) m.missing++
        else if (v[k].confidence === 'low' || v[k].validation !== 'reviewed') m.unresolved++
        else m.supported++
      }
      const win = last && p.outcome === 'winner',
        nextError = !!reply && j === h.length - 2 && ['forced', 'unforced'].includes(p.outcome)
      const credit = nextError && p.outcome === 'forced' && p.forcedBy === x.player
      contactRows.push({
        pointId,
        point,
        contact: j + 1,
        id: ids[j],
        methodology: version,
        method: 'video',
        viewOrder: x.order,
        reviewStatus: p.reviewed ? 'point_reviewed' : 'unreviewed',
        playerId: chart.players[x.player].id,
        source,
        t: x.t,
        shot: x.shot,
        side: x.side,
        confidence: x.confidence,
        nextId: reply ? ids[j + 1] : null,
        replyPlayer: reply ? chart.players[reply.player].id : null,
        projectedOpponentId: val('projectedLane')?.startsWith('slot_')
          ? chart.players[Number(val('projectedLane').at(-1))].id
          : null,
        ...(replayObservation(chart, point, j) ? { replayOnly: true, liveTime: null } : {}),
        replyTime: replayObservation(chart, point, j) ? null : reply?.t ?? null,
        immediateError: nextError ? p.outcome : null,
        directForcedCredit: credit,
        winner: win,
        smash54: x.shot === 'smash' ? win || credit : null,
        smash55:
          x.shot === 'smash' &&
          !failed &&
          val('smashReply') &&
          v.smashReply.validation === 'reviewed' &&
          v.smashReply.confidence !== 'low'
            ? val('smashReply') === 'legal_return'
            : null,
        observations: v,
      })
    }
  }
  for (const m of Object.values(coverage)) m.coverage = m.eligible ? m.supported / m.eligible : null
  return { profile, pointRows, attemptRows, contactRows, coverage, release: 'local review only' }
}
