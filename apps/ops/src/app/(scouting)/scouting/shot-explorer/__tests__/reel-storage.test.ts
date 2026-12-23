import { beforeEach, expect, it, vi } from 'vitest'
import { hash, prefix, publishedReel } from '../reel-storage'

const send = vi.hoisted(() => vi.fn())
vi.mock('@/lib/match-video-storage', () => ({
  videoStorage: () => ({ client: { send }, Bucket: 'private' }),
}))
const entry = {
  id: '00000000-0000-0000-0000-000000000001',
  video: '00000000-0000-0000-0000-000000000002',
  revision: 4,
}
const mask = Buffer.from('mask')
const camera = Buffer.from('{"point":2}')
const manifest = {
  version: 1,
  matchId: entry.id,
  uploadId: entry.video,
  reportRevision: 4,
  sourceWidth: 1920,
  sourceHeight: 1080,
  fps: 30,
  bytes: 105,
  points: 2,
  mask: hash(mask),
  cameras: [hash(Buffer.from('1')), hash(camera)],
}
function response(data: Buffer) {
  return { Body: { transformToByteArray: async () => data }, ContentLength: data.length }
}
function serve(meta: unknown) {
  send.mockResolvedValueOnce(response(Buffer.from(JSON.stringify(meta))))
}
beforeEach(() => send.mockReset())
it('loads the requested point and shared mask only, both under the same report revision', async () => {
  serve(manifest)
  send.mockResolvedValueOnce(response(camera)).mockResolvedValueOnce(response(mask))
  const source = await publishedReel(entry)
  expect(source?.bytes).toBe(105)
  expect(await source?.load(2)).toEqual({ raw: { point: 2 }, mask })
  expect(send.mock.calls.map(([cmd]) => cmd.input.Key)).toEqual(
    ['manifest.json', hash(camera), hash(mask)].map((k) => prefix(entry) + k),
  )
  await expect(source?.load(3)).rejects.toThrow('Unknown point')
  expect(send).toHaveBeenCalledTimes(3)
})
it('keeps uncalibrated matches available for browsing', async () => {
  send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } })
  expect(await publishedReel(entry)).toBeNull()
  send.mockRejectedValueOnce(Error('timeout'))
  await expect(publishedReel(entry)).rejects.toThrow('timeout')
})
it('rejects stale, incomplete and unsafe manifests before loading assets', async () => {
  for (const patch of [
    { reportRevision: 1 },
    { matchId: entry.video },
    { uploadId: entry.id },
    { points: 3 },
  ]) {
    serve({ ...manifest, ...patch })
    expect(await publishedReel(entry)).toBeNull()
  }
  serve({ ...manifest, mask: '../no' })
  await expect(publishedReel(entry)).rejects.toThrow()
  expect(send).toHaveBeenCalledTimes(5)
})
it('rejects wrong bytes even if a camera file has the expected length', async () => {
  serve(manifest)
  send.mockResolvedValueOnce(response(Buffer.from('{"point":1}'))).mockResolvedValueOnce(response(mask))
  const source = await publishedReel(entry)
  await expect(source?.load(2)).rejects.toThrow('Incorrect reel asset')
})
