import { createHash, randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { beforeEach, expect, it, vi } from 'vitest'
import { GET } from '../route'

const { auth, query } = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))

const id = randomUUID()
const video = randomUUID()
const sha = (v: string | Buffer) => createHash('sha256').update(v).digest('hex')
const freeze = sha('source')
function record(matchId = id, matched = 5) {
  const research = JSON.stringify({
    matchId, format: 'labvision-ultra/research-1.4', manifest: 'source', freeze, held: [],
    reviews: {
      rallies: { metrics: { outcome: { matched, total: 7 }, privateNote: 'hidden' } },
      openings: { metrics: { servePlacement: { agree: 11, comparable: 11, unclear: 1 }, returnDirection: { agree: 0, comparable: 0 } } },
    },
  })
  const chart = JSON.stringify({ matchId: id, version: '1.4', source: { duration: 100 }, fullCoverage: true,
    delivery: { parent: { freeze, digest: sha(research) } },
    points: Array.from({ length: 7 }, (_, i) => ({ start: i * 10, end: i * 10 + 3, outcome: 'winner', winner: 'a',
      contacts: [{ shot: 'serve', t: i * 10, player: 0 }] })),
  })
  const manifest = JSON.stringify({ sums: { 'chart.json': sha(chart) } })
  const archive_gzip = gzipSync(JSON.stringify({
    version: 1, packet: { format: 'labvision-ultra/1.4', manifest, digest: sha(manifest), files: { 'chart.json': gzipSync(chart).toString('base64') } },
    original: { research },
  }))
  return { original: true, imported: true, archive_gzip, archive_sha256: sha(archive_gzip),
    parent_sha256: freeze, freeze_sha256: sha(manifest), video: true, tracking: true }
}
function get(revision = 1) {
  return GET(new Request('https://admin.test/quality?video=' + video + '&revision=' + revision),
    { params: Promise.resolve({ id }) })
}
beforeEach(() => {
  auth.mockReset().mockResolvedValue({ user: { id: 'operator', isOperator: true } })
  query.mockReset().mockResolvedValue({ rows: [record()] })
})
it('returns only published evidence counts, uses comparable samples and does no writes', async () => {
  const res = await get()
  expect(res.headers.get('Cache-Control')).toContain('no-store')
  expect(await res.json()).toEqual({ coverage: expect.objectContaining({ unflagged: 7, total: 7 }), source: 'ultra14', video: true, tracking: true, sample: [
    { label: 'Ending type', known: 5, total: 7 }, { label: 'Serve direction', known: 11, total: 11 },
  ] })
  expect(query).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^SELECT /), [id, video, 1])
})
it('requires an operator and a valid revision before reading the archive', async () => {
  auth.mockResolvedValueOnce({ user: { id: 'viewer', isViewer: true } })
  expect((await get()).status).toBe(403)
  expect((await get(0)).status).toBe(400)
  expect(query).not.toHaveBeenCalled()
})
it('withholds stale or missing reviews when the saved report changes', async () => {
  query.mockResolvedValueOnce({ rows: [] })
  expect((await get()).status).toBe(409)
  expect(await (await get(2)).json()).toMatchObject({ source: 'edited', sample: [] })
  query.mockResolvedValueOnce({ rows: [{ ...record(), original: false }] })
  expect(await (await get()).json()).toMatchObject({ source: 'edited', sample: [] })
  query.mockResolvedValueOnce({ rows: [{ imported: false }] })
  expect(await (await get()).json()).toMatchObject({ source: 'unlinked', sample: [] })
})
it('rejects a mismatched match, damaged archive or invalid agreement counts', async () => {
  for (const row of [record(randomUUID()), { ...record(), archive_sha256: 'invalid' }, record(id, 8)]) {
    query.mockResolvedValueOnce({ rows: [row] })
    expect((await get()).status).toBe(503)
  }
})
