import { expect, vi, it } from 'vitest'
import { gunzipSync } from 'node:zlib'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { movementVersion, reportStore } from '../movement-publication'
import { GET } from '@/app/api/internal/lab-vision/results/[id]/route'
import type { AnalysisManifest } from '@/lib/scouting/use-analysis-result'

const id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const job = {
  id,
  video_id: id,
  updated_at: new Date(100),
  result: { viewer: { prefix: 'analysis/one', manifest: { movement: { version: 1 } } as AnalysisManifest } },
}
const version = movementVersion(job, 1)
const { auth, query } = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
it('changes version for corrected scouting, reprocessing, and replacement tracking', () => {
  expect(movementVersion(job, 2)).not.toBe(version)
  expect(movementVersion({ ...job, updated_at: new Date(200) }, 1)).not.toBe(version)
  expect(
    movementVersion({ ...job, result: { viewer: { ...job.result.viewer, prefix: 'analysis/two' } } }, 1),
  ).not.toBe(version)
})
it('isolates private reports by version and rejects arbitrary storage paths', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'movement-test-'))
  const store = reportStore(dir)
  try {
    await store.write(version, 'overview', { rows: [1] })
    expect(JSON.parse(gunzipSync((await store.read(version, 'overview'))!).toString())).toEqual({ rows: [1] })
    expect(await store.read(movementVersion(job, 2), 'overview')).toBeNull()
    await expect(store.read(version, '../other')).rejects.toThrow()
  } finally {
    store.close()
    await rm(dir, { recursive: true, force: true })
  }
})
it('checks report access and version before serving an asset', async () => {
  const call = (part: string, key = version) =>
    GET(new Request('https://local.test/?movement=' + part + '&version=' + key), {
      params: Promise.resolve({ id }),
    })
  auth.mockResolvedValue(null)
  expect((await call('overview')).status).toBe(401)
  expect(query).not.toHaveBeenCalled()
  auth.mockResolvedValue({ user: { id, isViewer: true } })
  query.mockImplementation(async (sql: string) => ({
    rows: [sql.includes('match_video_uploads') ? { id, source_clock: true, scout_revision: 1 } : job],
  }))
  expect((await call('player-4')).status).toBe(404)
  expect((await call('overview', movementVersion(job, 2))).status).toBe(404)
})
it('limits local sample overrides to local publication', async () => {
  const { publishMovement } = await import('../movement-publication')
  await expect(publishMovement(id, { sourceDir: '/tmp/source' })).rejects.toThrow('local previews only')
})
