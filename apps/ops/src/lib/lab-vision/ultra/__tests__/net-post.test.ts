import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { contactLog, type ContactRally } from '@/lib/scouting/contact-log'
import { replay, validateDoc, type ScoutDoc } from '@/lib/scouting/model'
import { scoutingDocument } from '../../../../../../../extensions/scouting-video-overlay/match.mjs'
import { validateVideoState } from '../../../../../../../extensions/scouting-video-overlay/server-model.mjs'
import { compile } from '../ultra.mjs'
import { shotSeeds } from '../../shot-map'
import { ultraCoverage } from '@/lib/scouting/ultra-coverage'
import { profile } from '../tactical.mjs'

const evidence = 'The opponent touched the post on exiting the court.'
const secondLook = 'The other angle shows the contact after the forehand.'
function fixture() {
  const players = [0, 1, 2, 3].map(i => ({ id: randomUUID(), name: 'Test ' + i }))
  const order = [3, 2, 0, 1]
  const contacts = ['serve', 'return', 'groundstroke'].map((shot, i) => ({
    t: i + 1, shot, player: [0, 2, 1][i], order, side: 'forehand', confidence: 'high',
  }))
  const point = {
    start: 1, end: 3.25, server: 0, near: 'a', winner: 'a', outcome: 'net_post', reviewed: true,
    reason: evidence, confidence: 'high', contacts, violationRule: 'net-post contact',
    violationBy: 2, violationTime: 3.25, opening: { servePlacement: 'middle' },
    ending: { status: 'net-post', evidence, secondLook, unresolved: false, contested: true, checked: true },
  }
  return {
    version: '1.4', purpose: 'first-report', measurementProfile: structuredClone(profile),
    matchId: randomUUID(), runId: randomUUID(), players, rule: 'star-point',
    source: { duration: 10, sha256: 'a'.repeat(64) }, firstServer: 0, otherServer: 2, near: 'a',
    fullCoverage: false, windows: [{ start: 0, end: 10, checked: true, count: 1 }],
    points: [point], positionChanges: [], movement: [],
    videoSetup: {
      upload: 'new', confirmed: true, recording: 'broadcast', t: 1, order, includeBallTracking: true,
      points: [[.3,.28],[.7,.28],[.87,.86],[.13,.86],[.24,.47],[.76,.47],[.4,.33],[.56,.36],[.36,.71],[.7,.76]],
    },
  }
}

describe('reviewed loss of point on the net post', () => {
  it('awards the point, keeps the service and all three legal contacts and gives no personal credit', () => {
    const input = fixture()
    const result = compile(input)
    expect(result.review).toEqual([])
    expect(result.ready).toBe(false) // one point cannot publish as a full match
    const state = validateVideoState(result.document)
    const native = scoutingDocument(state) as ScoutDoc
    const match = replay(native)
    expect(match.points).toBe(1)
    expect(match.unclassified).toBe(0)
    expect(match.tracking.service[0].points).toBe(1)
    expect(match.tracking.timeline).toHaveLength(1)
    const [point] = match.tracking.timeline
    expect(point).toMatchObject({
      winner: 'a', player: 2, outcome: 'net_post', opening: { servePlacement: 'middle' },
      lastContact: { player: 1, shot: 'groundstroke', side: 'forehand', previousPlayer: 2, previousShot: 'return' },
    })
    expect(point.shot).toBeUndefined()
    expect(Date.parse(point.at) - Date.parse(point.rallyStartedAt!)).toBe(2250)
    const { log } = contactLog([point], state.rallies as ContactRally[])
    expect(log[0].contacts.map(({ player, shot, t }) => ({ player, shot, t }))).toEqual(
      input.points[0].contacts.map(({ player, shot, t }) => ({ player, shot, t }))
    )
    for (const stats of match.stats) expect(stats).toMatchObject({
      winners: 0, forced: 0, unforced: 0, assists: 0, forcedErrorsCreated: 0, netTouches: 0, smashes: 0,
    })
    const seeds = shotSeeds({
      source: { matchId: input.matchId, originalDocument: state, players: input.players },
      manifest: {
        start: 0, end: 10, duration: 10, partial: false, chunks: 1, coverage: [[0, 10, 1]],
        players: input.players.map((p, i) => ({ ...p, team: Math.floor(i / 2), key: 'p' + i })),
      },
      alignment: { version: 1, offsetSeconds: 0, method: 'source-video-seconds' },
      jobId: randomUUID(), videoId: randomUUID(), annotations: [],
    })
    expect(seeds).toHaveLength(2) // the serve is not a manual tap
    expect(seeds.at(-1)).toMatchObject({
      time: 3, outcome: 'rally', rallyOutcome: 'net_post', playerId: input.players[1].id, shotType: 'groundstroke',
    })
    expect(seeds.every(item => item.outcome === 'rally')).toBe(true)
    const covered = ultraCoverage(input, [])
    expect(covered.rows[0]).toMatchObject({ known: 1, total: 1 })
    expect(covered.rows[1]).toMatchObject({ known: 3, total: 3 })
    expect(covered.unflagged).toBe(1)
    expect(() => validateDoc(native)).toThrow()
  })

  it.each([
    { violationBy: 0 }, { violationBy: 4 }, { violationBy: 2.5 }, { violationBy: undefined },
    { violationTime: 3 }, { end: 3, violationTime: 3 }, { violationRule: 'net cord' },
    { reviewed: false }, { incomplete: true }, { unresolved: true }, { winner: 'b' },
    { assistBy: 0 }, { forcedBy: 2 }, { netTouch: true }, { netCord: true }, { x4: true },
    { outcome: 'winner' }, { outcome: 'unforced' }, { outcome: 'forced' },
  ])('refuses conflicting metadata %j', patch => {
    const chart = fixture()
    Object.assign(chart.points[0], patch)
    expect(() => compile(chart)).toThrow()
  })

  it.each([{ checked: false }, { contested: false }, { unresolved: true }, { secondLook: evidence },
    { secondLook: ' ' }, { evidence: '' }, { status: 'no-reply' }])('requires two readings %j', patch => {
    const chart = fixture()
    Object.assign(chart.points[0].ending, patch)
    expect(() => compile(chart)).toThrow(/net-post ruling/)
  })

  it.each(['1.2', '1.3'])('leaves %s unchanged', version => {
    expect(() => compile({ ...fixture(), version })).toThrow(/net-post ruling/)
  })

  it('refuses a mismatch between the actual stroke and the post event on native replay', () => {
    const input = compile(fixture()).document
    const [r] = input.rallies as { point: { violationBy: number; player: number; violationTime: number } }[]
    for (const patch of [{ player: 0 }, { violationBy: 1 }, { violationTime: 3.2 }]) {
      const bad = { ...input, rallies: [{ ...r, point: { ...r.point, ...patch } }] }
      expect(() => validateVideoState(bad)).toThrow(/net-post/)
    }
  })
})
