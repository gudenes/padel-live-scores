import { expect, it, vi } from 'vitest'
import { gzipSync } from 'node:zlib'
import { approvedIds, approvedRelease, selectEditions } from '../approved-match-details'
import type { SessionRow } from '../intelligence/model'
const { send, check } = vi.hoisted(() => ({ send: vi.fn(), check: vi.fn() }))
vi.mock('@/lib/match-video-storage', () => ({
  videoStorage: () => ({ client: { send, destroy: vi.fn() }, Bucket: 'test' }),
}))
vi.mock('@/lib/lab-vision/ultra/comparison', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lab-vision/ultra/comparison')>()),
  checkComparison: check,
}))
it('limits the selected editions to three exact versions and leaves newer scouts alone', async () => {
  expect(approvedIds).toHaveLength(3)
  expect(approvedRelease('toString')).toBeUndefined()
  for (const id of approvedIds) {
    const r = approvedRelease(id)!
    expect(approvedRelease(id, r.revision, new Date(r.updated))).toEqual(r)
    expect(approvedRelease(id, r.revision + 1)).toBeUndefined()
    expect(approvedRelease(id, r.revision, '2026-01-01')).toBeUndefined()
    const base = { match_id: id, source: 'video', revision: r.revision, updated_at: r.updated, manual: false }
    const rows = [
      { ...base, manual: true },
      { ...base, source: 'admin' },
      { ...base, revision: r.revision + 1 },
    ] as SessionRow[]
    expect(await selectEditions(rows)).toBe(false)
    expect(rows.some((row) => row.edition)).toBe(false)
  }
  expect(check).not.toHaveBeenCalled()
  expect(send).not.toHaveBeenCalled()
})
it('keeps the original and retries after a storage or integrity failure', async () => {
  const id = approvedIds[0],
    r = approvedRelease(id)!
  const row = {
    match_id: id,
    revision: r.revision,
    updated_at: r.updated,
    manual: false,
    source: 'video',
    document: { original: true },
  } as unknown as SessionRow
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    check.mockRejectedValueOnce(Error('recording changed'))
    expect(await selectEditions([row])).toBe(true)
    expect(send).not.toHaveBeenCalled()
    const buf = gzipSync('{}')
    send.mockResolvedValue({ Body: { transformToByteArray: async () => buf }, ContentLength: buf.length })
    for (let i = 0; i < 2; i++) expect(await selectEditions([row])).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
    expect(row.document).toEqual({ original: true })
    expect(row.edition).toBeUndefined()
  } finally {
    warn.mockRestore()
  }
})
