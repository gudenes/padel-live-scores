import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { POST } from '../route'
import { loadComparison } from '@/lib/lab-vision/ultra/comparison'
const { auth, query, send, approved } = vi.hoisted(() => ({
  auth: vi.fn(),
  query: vi.fn(),
  send: vi.fn(),
  approved: {} as Record<string, string>,
}))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
vi.mock('@/lib/match-video-storage', () => ({
  videoStorage: () => ({ Bucket: 'private', client: { send } }),
}))
vi.mock('@/lib/lab-vision/ultra/comparison-releases.json', () => ({ default: approved }))
vi.mock('@/lib/rate-limit', () => ({ check: () => ({ allowed: true }) }))
const id = randomUUID(),
  players = Array.from({ length: 4 }, () => ({ id: randomUUID() }))
const pack = {
  format: 'labvision-ultra/comparison-1.4',
  matchId: id,
  players,
  draft: false,
  held: [],
  contacts: 2,
  points: [{ ultra: { point: '1' }, hits: [{}, {}] }],
  freeze: 'a'.repeat(64),
  sets: [
    { a: 6, b: 3 },
    { a: 6, b: 4 },
  ],
  revision: 45,
  bytes: 1024,
  duration: 2800,
  videoId: randomUUID(),
}
const raw = JSON.stringify(pack)
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const row = {
  status: 'finished',
  roster: players.map((p) => p.id),
  sets: pack.sets,
  revision: 45,
  byte_size: 1024,
  duration_seconds: 2800,
}
const read = (s = raw) => ({ Body: { transformToString: async () => s }, ContentLength: s.length })
function call(
  action = 'preview-comparison',
  snapshot = raw,
  digest = '',
  origin = 'https://admin.padellabs.tech',
) {
  return POST(
    new Request('https://admin.padellabs.tech/api/internal/lab-vision/ultra/' + id + '?action=' + action, {
      method: 'POST',
      headers: { origin, 'x-ultra-digest': digest },
      body: JSON.stringify({ snapshot }),
    }),
    { params: Promise.resolve({ id }) },
  )
}
beforeEach(() => {
  vi.resetAllMocks()
  auth.mockResolvedValue({ user: { id: randomUUID(), isOperator: true } })
  approved[id] = hash(raw)
  query.mockResolvedValue({ rows: [row] })
})
describe('read-only Ultra comparisons', () => {
  it('requires an administrator and a same-origin request', async () => {
    expect((await call(undefined, raw, '', 'https://invalid.example')).status).toBe(403)
    auth.mockResolvedValue({ user: { id: randomUUID(), isViewer: true } })
    expect((await call()).status).toBe(403)
    expect(query).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })
  it('previews without storage writes and verifies the exact stored bytes', async () => {
    const preview = await (await call()).json()
    expect(preview).toMatchObject({ digest: hash(raw), saved: false, contacts: 2, points: 1 })
    expect(send).not.toHaveBeenCalled()
    send.mockResolvedValueOnce({}).mockResolvedValueOnce(read())
    const save = await call('publish-comparison', raw, preview.digest)
    expect((await save.json()).saved).toBe(true)
    expect(send.mock.calls[0][0].input).toMatchObject({
      Bucket: 'private',
      IfNoneMatch: '*',
      Body: raw,
      Key: 'scouting-comparisons/1.4/' + id + '/' + hash(raw) + '.json',
    })
    expect(send.mock.calls[1][0].input.Key).toEqual(send.mock.calls[0][0].input.Key)
    for (const [sql] of query.mock.calls) expect(sql).not.toMatch(/\b(insert|update|delete|merge)\b/i)
  })
  it('rejects altered bytes, wrong digest, drafts and mismatched matches before querying', async () => {
    expect((await call(undefined, raw + ' ')).status).toBe(409)
    expect((await call('publish-comparison', raw, 'bad')).status).toBe(409)
    for (const override of [
      { matchId: randomUUID() },
      { draft: true },
      { held: [12] },
      { contacts: 5 },
      { points: [{ status: 'Provisional', hits: [{}, {}] }] },
    ]) {
      const s = JSON.stringify({ ...pack, ...override })
      approved[id] = hash(s)
      expect((await call(undefined, s)).status).toBe(409)
    }
    expect(query).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })
  it('rejects a stale manual revision or a different video, score or roster', async () => {
    for (const override of [
      { revision: 46 },
      { byte_size: 2 },
      { duration_seconds: 50 },
      { sets: [] },
      { roster: [] },
    ]) {
      query.mockResolvedValueOnce({ rows: [{ ...row, ...override }] })
      expect((await call('publish-comparison', raw, hash(raw))).status).toBe(409)
    }
    expect(send).not.toHaveBeenCalled()
  })
  it('rejects a duplicate and never reports a failed read-back as saved', async () => {
    send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 412 } })
    expect((await call('publish-comparison', raw, hash(raw))).status).toBe(409)
    send.mockResolvedValueOnce({}).mockResolvedValueOnce(read('bad'))
    expect((await call('publish-comparison', raw, hash(raw))).ok).toBe(false)
    send.mockRejectedValueOnce({ name: 'NoSuchKey' })
    expect(await loadComparison(id)).toBeNull()
    await expect(loadComparison(randomUUID())).rejects.toThrow()
  })
})
