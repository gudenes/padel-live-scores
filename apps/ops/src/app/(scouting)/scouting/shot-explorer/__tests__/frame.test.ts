import { beforeEach, expect, it, vi } from 'vitest'
import { GET } from '../frame/route'

const { auth, frame } = vi.hoisted(() => ({ auth: vi.fn(), frame: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('../frames', () => ({ frame }))
const video = '00000000-0000-0000-0000-000000000001'
const request = (key = '59-6', id = video, revision = '1') =>
  GET(
    new Request(
      'https://example.test/scouting/shot-explorer/frame?' +
        new URLSearchParams({ video: id, revision, key }),
    ),
  )
beforeEach(() => {
  vi.resetAllMocks()
  auth.mockResolvedValue({ user: { id: 'viewer', isViewer: true } })
})
it('keeps stills private even if a link is copied', async () => {
  auth.mockResolvedValueOnce(null).mockResolvedValueOnce({ user: { id: 'unscoped' } })
  expect((await request()).status).toBe(403)
  expect((await request()).status).toBe(403)
  expect(frame).not.toHaveBeenCalled()
})
it('rejects invalid keys and video identifiers before touching the filesystem', async () => {
  expect((await request('../image')).status).toBe(400)
  expect((await request('59-6', '../video')).status).toBe(400)
  expect((await request('59-6', video, '0')).status).toBe(400)
  expect(frame).not.toHaveBeenCalled()
})
it('binds stills to a video, report revision and contact with no public caching', async () => {
  frame
    .mockResolvedValueOnce({ data: new Uint8Array([0xff, 0xd8]), type: 'image/jpeg' })
    .mockRejectedValueOnce(new Error())
  const result = await request()
  expect(frame).toHaveBeenCalledWith(video, 1, '59-6')
  expect(result.headers.get('Cache-Control')).toContain('no-store')
  expect(result.headers.get('Content-Type')).toBe('image/jpeg')
  expect((await request('59-cover')).status).toBe(404)
})

it('serves optimized thumbnails privately', async () => {
  frame.mockResolvedValueOnce({ data: Buffer.from('avif'), type: 'image/avif' })
  const result = await request()
  expect(result.headers.get('Content-Type')).toBe('image/avif')
  expect(result.headers.get('Cache-Control')).toContain('private')
  expect(await result.text()).toBe('avif')
})
