import { describe, expect, it, vi, beforeEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import { POST } from '../route'
import {
  checkFlags,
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
