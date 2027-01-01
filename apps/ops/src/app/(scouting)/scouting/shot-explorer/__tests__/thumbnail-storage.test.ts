import { expect, it, vi } from 'vitest'
import { hash } from '../reel-storage'
import { remoteImage, parseIndex, thumbnailPrefix, remoteIndex } from '../thumbnail-storage'
const send = vi.hoisted(() => vi.fn())
vi.mock('@/lib/match-video-storage', () => ({
  videoStorage: () => ({ client: { send }, Bucket: 'private' }),
}))
const video = '00000000-0000-0000-0000-000000000001'
const bytes = Buffer.from('avif')
const digest = hash(bytes)
const base = {
  version: 1,
  video,
  revision: 1,
  picks: [{ number: 59, title: 'Volley' }],
  images: { '59-6': digest, '59-cover': digest },
}
function manifest(revision: number) {
  return Buffer.from(JSON.stringify({ ...base, revision }))
}
function serve(data: Buffer) {
  send.mockResolvedValueOnce({ ContentLength: data.length, Body: { transformToByteArray: async () => data } })
}
it('rejects stale manifests, unsafe keys and missing covers', () => {
  for (const patch of [
    { video: video.replace(/1$/, '2') },
    { revision: 2 },
    { images: { '59-6': digest } },
    { images: { ...base.images, '../x': digest } },
    { images: { ...base.images, '59-6': '../x' } },
  ]) {
    expect(() => parseIndex(Buffer.from(JSON.stringify({ ...base, ...patch })), video, 1)).toThrow()
  }
})
it('shares reads, verifies the bytes and limits read keys to the private revision', async () => {
  send.mockClear()
  serve(manifest(2))
  serve(bytes)
  const read = () => remoteImage(video, 2, '59-6')
  expect(await Promise.all([read(), read()])).toEqual([bytes, bytes])
  await expect(remoteImage(video, 2, '1-0')).rejects.toThrow('Unknown')
  expect(send.mock.calls.map(([cmd]) => cmd.input.Key)).toEqual(
    ['manifest.json', digest + '.avif'].map((k) => thumbnailPrefix(video, 2) + k),
  )
})
it('recovers after missing publications or corrupt images without caching failures', async () => {
  send.mockRejectedValueOnce(Error('missing'))
  await expect(remoteIndex(video, 3)).rejects.toThrow('missing')
  serve(manifest(3))
  serve(Buffer.from('bad'))
  serve(bytes)
  await expect(remoteImage(video, 3, '59-cover')).rejects.toThrow('Invalid thumbnail')
  expect(await remoteImage(video, 3, '59-cover')).toEqual(bytes)
})
