import { describe, expect, it, vi, beforeEach } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { POST } from '../route'
import {
  checkFlags,
  decodeResearch,
  newDecision,
  saveDecision,
  history,
  type Summary,
  checkResearchTarget,
} from '@/lib/lab-vision/ultra/research'
import { scouterRouteAllowed } from '@/lib/scouting-permissions'
const { auth, send, query } = vi.hoisted(() => ({ auth: vi.fn(), send: vi.fn(), query: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('@/lib/rate-limit', () => ({ check: () => ({ allowed: true }) }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
vi.mock('@/lib/match-video-storage', () => ({ videoStorage: () => ({ Bucket: 'test', client: { send } }) }))
const id = randomUUID(),
  digest = 'b'.repeat(64),
  freeze = 'a'.repeat(64)
const summary = {
  id,
  digest,
  freeze,
  held: [1],
  names: ['A', 'B', 'C', 'D'],
  sets: [{ a: 6, b: 0 }],
  points: 48,
  contacts: 202,
  round: 'Final',
  event: 'Cup',
  published: '2026',
} satisfies Summary
const chart = {
  players: summary.names.map((id) => ({ id })),
  observedSets: summary.sets,
  matchId: id,
  points: [{ start: 1, end: 3, ending: { unresolved: true }, contacts: [] }],
} as unknown as Parameters<typeof checkFlags>[0]
const packet = {
  held: [1],
  clips: { 1: { sha: freeze, from: 0, length: 5, bytes: 500 } },
} as unknown as Parameters<typeof checkFlags>[1]
const body = { action: 'correct', point: 1, tag: 'empty', digest, note: 'Last shot was a volley.' }
const post = (action: string, data: unknown = body, origin = 'https://admin.padellabs.tech') =>
  POST(
    new Request('https://admin.padellabs.tech/api/internal/lab-vision/ultra/' + id + '?action=' + action, {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify(data),
    }),
    { params: Promise.resolve({ id }) },
  )
beforeEach(() => {
  vi.resetAllMocks()
  auth.mockResolvedValue({ user: { id: 'op', isOperator: true } })
})
describe('separate research reports', () => {
  it('permits read-only browsing but reserves decisions and imports for operators', async () => {
    expect(scouterRouteAllowed('/scouting/ultra', 'GET', true)).toBe(true)
    expect(scouterRouteAllowed('/scouting/ultra', 'POST', true)).toBe(false)
    expect((await post('review-point', body, 'https://other.invalid')).status).toBe(403)
    auth.mockResolvedValue({ user: { id: 'viewer', isViewer: true } })
    for (const action of ['preview', 'publish', 'review-point']) expect((await post(action)).status).toBe(403)
    expect(send).not.toHaveBeenCalled()
  })
  it('rejects a partial package before any write', async () => {
    expect(
      (await post('publish', { format: 'labvision-ultra/research-1.4', matchId: id, manifest: '{}' })).status,
    ).toBe(409)
    expect(send).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
  })
  it('requires exact flag coverage and rejects gaps even if the package calls them disputes', () => {
    const review = [
      [1, 'unresolved or partial'],
      [1, 'Check last live contact or fault'],
    ]
    expect(() => checkFlags(chart, packet, review, false)).not.toThrow()
    expect(() => checkFlags(chart, { ...packet, held: [] }, review, false)).toThrow()
    expect(() => checkFlags(chart, { ...packet, clips: {} }, review, false)).toThrow()
    expect(() => checkFlags(chart, packet, review, true)).toThrow()
    expect(() => checkFlags(chart, packet, [[0, 'Unreviewed source interval']], false)).toThrow()
    expect(() => checkFlags(chart, packet, [[1, 'assist decision']], false)).toThrow()
  })
  it('permits a flagged opening only with a full audit, contacts, evidence and an explicit provisional package', () => {
    const p = {
      ...chart.points[0],
      incomplete: true,
      reason: 'Pass',
      ending: { evidence: 'Pass visible' },
      contacts: [
        { pending: true, player: 0, order: [0, 1, 2, 3], t: 1, shot: 'serve' },
        { player: 2, order: [0, 1, 2, 3], t: 3, shot: 'return' },
      ],
    }
    const window = { start: 0, end: 5, count: 1, checked: true, gap: true }
    const draft = {
      ...chart,
      source: { duration: 5, sha256: digest },
      windows: [window],
      fullCoverage: false,
      points: [p],
    }
    const flagged = { ...packet, provisional: true as const }
    const issues = [
      [1, 'unresolved or partial'],
      [0, 'Check timeline at 0'],
      [1, 'Unresolved contact 1'],
    ]
    expect(() => checkFlags(draft, flagged, issues, false)).not.toThrow()
    expect(() => checkFlags(draft, packet, issues, false)).toThrow()
    for (const change of [{ checked: false }, { start: 1 }, { end: 4 }, { count: 2 }, { gap: false }]) {
      expect(() =>
        checkFlags({ ...draft, windows: [{ ...window, ...change }] }, flagged, issues, false),
      ).toThrow()
    }
    for (const change of [
      { reason: '' },
      { ending: {} },
      { contacts: p.contacts.slice(0, 1) },
      { contacts: p.contacts.slice(1) },
    ]) {
      expect(() => checkFlags({ ...draft, points: [{ ...p, ...change }] }, flagged, issues, false)).toThrow()
    }
    for (const issue of [
      [0, 'Check timeline at 1'],
      [0, 'Reconcile reviewed and native counts for player 0'],
      [1, 'Review overhead 1'],
      [1, 2, 'low confidence'],
      [1, 'assist decision'],
    ]) {
      expect(() => checkFlags(draft, flagged, [...issues, issue], false)).toThrow()
    }
    expect(() => checkFlags(draft, { ...flagged, clips: {} }, issues, false)).toThrow()
    expect(() => checkFlags(draft, { ...flagged, held: [] }, issues, false)).toThrow()
  })
  it('keeps low confidence calls on complete recordings tied to the exact flag, clip and window', () => {
    const p = {
      ...chart.points[0],
      reason: 'Unclear overhead',
      ending: { evidence: 'Visible finish' },
      contacts: [{ player: 0, order: [0, 1, 2, 3], t: 1, shot: 'vibora', confidence: 'low' }],
    }
    const window = { start: 0, end: 5, count: 1, checked: true }
    const c = {
      ...chart,
      source: { duration: 5, sha256: digest },
      windows: [window],
      fullCoverage: true,
      points: [p],
    }
    const b = { ...packet, provisional: true as const }
    const review = [
      [1, 1, 'low confidence'],
      [1, 'Review overhead 1'],
    ]
    expect(() => checkFlags(c, b, review, false)).not.toThrow()
    expect(() => checkFlags(c, packet, review, false)).toThrow()
    expect(() => checkFlags(c, { ...b, held: [] }, review, false)).toThrow()
    expect(() => checkFlags(c, { ...b, clips: {} }, review, false)).toThrow()
    expect(() => checkFlags(c, b, [[1, 2, 'low confidence']], false)).toThrow()
    for (const change of [{ checked: false }, { start: 1 }, { end: 4 }, { count: 2 }, { gap: true }]) {
      expect(() => checkFlags({ ...c, windows: [{ ...window, ...change }] }, b, review, false)).toThrow()
    }
    for (const change of [{ incomplete: true }, { ending: {} }, { contacts: [] }]) {
      expect(() => checkFlags({ ...c, points: [{ ...p, ...change }] }, b, review, false)).toThrow()
    }
  })
  it('distinguishes coverage from confidence and never treats an absent ending as a dispute', () => {
    const hash = (data: string) => createHash('sha256').update(data).digest('hex')
    const point = {
      start: 5,
      end: 9,
      winner: 'b',
      server: 0,
      firstFault: 5,
      reason: 'Two faults',
      ending: {
        status: 'double-fault',
        evidence: 'Net on second serve',
        checked: true,
        secondLook: 'First serve long',
      },
      reviewed: true,
      outcome: 'double_fault',
      contacts: [],
    }
    function decode(change: Record<string, unknown> = {}, complete = true, provisional = true, gap = false) {
      const frozen = JSON.stringify({
        matchId: id,
        purpose: 'benchmark',
        version: '1.4',
        fullCoverage: complete,
        windows: [{ start: 0, end: 10, count: 1, checked: true, gap }],
        points: [{ ...point, ...change }],
      })
      const manifest = JSON.stringify({ sums: { 'chart.json': hash(frozen) } })
      return decodeResearch(
        id,
        JSON.stringify({
          format: 'labvision-ultra/research-1.4',
          matchId: id,
          provisional,
          manifest,
          freeze: hash(manifest),
          chart: gzipSync(frozen).toString('base64'),
        }),
      )
    }
    expect(decode().c.fullCoverage).toBe(true)
    expect(decode({}, true, false).c.points[0].contacts).toEqual([])
    expect(() => decode({}, true, true, true)).toThrow()
    expect(() => decode({}, false, false)).toThrow()
    for (const change of [
      { reviewed: false },
      { incomplete: true },
      { firstFault: undefined },
      { outcome: 'unforced' },
      { winner: 'a' },
      { ending: { ...point.ending, secondLook: point.ending.evidence } },
      { outcome: 'winner', contacts: [{ shot: 'serve' }], ending: { status: 'gap', evidence: 'Hidden' } },
      { outcome: 'winner', contacts: [{ shot: 'serve' }], ending: { status: 'no-reply', evidence: '' } },
    ])
      expect(() => decode(change)).toThrow()
  })
  it('requires both checked fault evidence and a matching score for a point with no rally', () => {
    const ending = {
      status: 'double-fault',
      evidence: 'Long then net',
      secondLook: 'Confirmed on replay',
      checked: true,
      unresolved: true,
    }
    const p = {
      ...chart.points[0],
      reason: 'Second serve hits net',
      outcome: 'double_fault',
      reviewed: true,
      firstFault: 1,
      server: 0,
      winner: 'b',
      ending,
    }
    const c = {
      ...chart,
      source: { duration: 5, sha256: digest },
      fullCoverage: true,
      windows: [{ start: 0, end: 5, count: 1, checked: true }],
    }
    const check = (change: Partial<(typeof chart.points)[number]>) =>
      checkFlags(
        { ...c, points: [{ ...p, ...change }] },
        { ...packet, provisional: true },
        [[1, 'Check last live contact or fault']],
        false,
      )
    expect(() => check({})).not.toThrow()
    expect(() => check({ server: 3, winner: 'a' })).not.toThrow()
    for (const change of [
      { outcome: 'winner' },
      { incomplete: true },
      { winner: 'a' },
      { server: -1 },
      { server: 4 },
      { reviewed: false },
      { firstFault: undefined },
      { firstFault: 0 },
      { firstFault: 3 },
      { ending: { ...ending, checked: false } },
      { ending: { ...ending, status: 'winner' } },
      { ending: { ...ending, evidence: ' ' } },
      { ending: { ...ending, secondLook: '' } },
      { contacts: [{ player: 0, shot: 'serve', t: 2, order: [0, 1, 2, 3] }] },
    ])
      expect(() => check(change)).toThrow()
  })
  it('rejects existing scouts or drift in the roster or set score', async () => {
    const row = { roster: summary.names, sets: summary.sets, status: 'finished', scout: false }
    query.mockResolvedValueOnce({ rows: [row] })
    await checkResearchTarget(chart)
    for (const diff of [{ scout: true }, { sets: [] }, { roster: [] }, { status: 'retired' }]) {
      query.mockResolvedValueOnce({ rows: [{ ...row, ...diff }] })
      await expect(checkResearchTarget(chart)).rejects.toThrow()
    }
  })
  it('rejects an empty correction, wrong release or unflagged point', () => {
    for (const bad of [{ point: 2 }, { digest: freeze }, { note: '  ' }, { action: 'delete' }])
      expect(() => newDecision(summary, { ...body, ...bad }, 'op')).toThrow()
  })
  it('records decisions with the current operator and rejects stale concurrent edits', async () => {
    let doc = '',
      v = 0
    send.mockImplementation(async (cmd) => {
      const input = cmd.input
      if (input.Body) {
        expect(input.Key).toContain('/decisions/')
        if (v) expect(input.IfMatch).toBe('etag' + v)
        else expect(input.IfNoneMatch).toBe('*')
        doc = input.Body
        v++
        return {}
      }
      const raw = input.Key.includes('/index/') ? JSON.stringify(summary) : doc
      if (!raw) throw Object.assign(Error(), { name: 'NoSuchKey' })
      return { ContentLength: raw.length, ETag: 'etag' + v, Body: { transformToString: async () => raw } }
    })
    const { tag } = await saveDecision(id, body, 'op')
    await expect(saveDecision(id, body, 'different')).rejects.toThrow('Another reviewer')
    await saveDecision(id, { ...body, tag, action: 'reopen' }, 'second')
    const { h } = await history(summary)
    expect(h.events.map((e) => e.operator)).toEqual(['op', 'second'])
    expect(v).toBe(2)
    expect(query).not.toHaveBeenCalled()
  })
})
