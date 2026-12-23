import { afterEach, expect, it, vi } from 'vitest'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import type { Clip } from '../catalog'
import { bounds, preset, showResult, verifiedCamera } from '../reel-model'
import { readRange } from '../reel-render'
import { GET } from '../reel/route'
const { auth, recording, reelSource } = vi.hoisted(() => ({
  auth: vi.fn(),
  recording: vi.fn(),
  reelSource: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('../data', () => ({ recording }))
vi.mock('../frames', () => ({ reelSource }))
const setScores = [
  { a: 5, b: 7 },
  { a: 7, b: 6 },
  { a: 6, b: 6 },
]
const state = (b: number) => ({
  sets: setScores,
  currentGame: { a: 0, b },
  servingTeam: 'a',
  phase: 'tiebreak',
})
const point = { id: 'r', number: 229, before: state(1), after: state(2) } as TimelinePoint
const camera = {
  first: 100,
  serve: 130,
  finish: 400,
  center: Array(345).fill(960),
  gap: 0,
  before: '',
  after: '',
  rally: 'r',
  point: 229,
  check: [1, 2].map((n) => [
    [
      [5, 7],
      [7, 6],
      [6, 6],
    ],
    [0, n],
    'a',
    'tiebreak',
  ]),
}
const clip = { point: { start: 130 / 30, end: 400 / 30 }, time: 10, outcome: 'live' } as Clip
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
it('rejects carried scores from the last game and mismatched camera assets', () => {
  expect(verifiedCamera(camera, point)).toBe(true)
  expect(
    verifiedCamera(
      {
        ...camera,
        check: [2, 3].map((n) => [
          [
            [5, 7],
            [7, 6],
            [6, 6],
          ],
          [4, n],
          'a',
          'tiebreak',
        ]),
      },
      point,
    ),
  ).toBe(false)
  expect(verifiedCamera({ ...camera, rally: 'different' }, point)).toBe(false)
  expect(verifiedCamera({ ...camera, center: [900] }, point)).toBe(false)
})
it('keeps the result visible for the final 40 frames of a full rally', () => {
  expect(preset(camera, clip, 'Full rally')).toEqual({ from: 100, to: 445 })
  expect(showResult(camera, 404)).toBe(false)
  expect(showResult(camera, 405)).toBe(true)
  expect(preset(camera, clip, 'Shot')).toEqual({ from: 219, to: 363 })
  expect(preset(camera, { ...clip, outcome: 'winner' }, 'Shot').to).toBe(445)
})
it('starts before the live serve and rejects contacts outside the recording', () => {
  expect(bounds({ ...camera, serve: 240 }, clip).low).toBe(210)
  expect(() => bounds(camera, { ...clip, time: 20 })).toThrow()
})
it('does not render a revoked, missing or replaced recording', async () => {
  const id = '00000000-0000-0000-0000-000000000001'
  const req = new Request(
    'https://example.test/scouting/shot-explorer/reel?video=' +
      id +
      '&match=' +
      id +
      '&revision=1&point=229&rally=r',
  )
  auth.mockResolvedValueOnce(null).mockResolvedValue({ user: { id: 'viewer', isViewer: true } })
  expect((await GET(req)).status).toBe(403)
  expect(reelSource).not.toHaveBeenCalled()
  expect((await GET(req)).status).toBe(409)
  expect(reelSource).not.toHaveBeenCalled()
  recording.mockResolvedValue({ bytes: 60, timeline: [point] })
  expect((await GET(req)).status).toBe(404)
  const load = vi.fn().mockResolvedValue({ raw: camera, mask: Buffer.from('mask') })
  reelSource.mockResolvedValue({ bytes: 50, points: 1, load })
  expect((await GET(req)).status).toBe(409)
  expect(load).not.toHaveBeenCalled()
  reelSource.mockResolvedValue({ bytes: 60, points: 1, load })
  const response = await GET(req)
  expect(response.status).toBe(200)
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  expect(load).toHaveBeenCalledWith(229)
  expect(await response.json()).toMatchObject({ bytes: 60, mask: 'data:image/png;base64,bWFzaw==' })
  load.mockResolvedValueOnce({ raw: { ...camera, rally: 'wrong' }, mask: Buffer.from('mask') })
  expect((await GET(req)).status).toBe(409)
  load.mockRejectedValueOnce(Error('unavailable'))
  expect((await GET(req)).status).toBe(503)
})
it('checks exact byte ranges and rejects a replaced or truncated source', async () => {
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(new Uint8Array([5, 6]), { status: 206, headers: { 'Content-Range': 'bytes 5-6/7' } }),
    )
    .mockResolvedValueOnce(new Response('redirect'))
    .mockResolvedValueOnce(
      new Response(new Uint8Array([5]), { status: 206, headers: { 'Content-Range': 'bytes 5-6/7' } }),
    )
  vi.stubGlobal('fetch', mock)
  const read = () => readRange('/video', 5, 7, 7, new AbortController().signal)
  expect(await read()).toEqual(new Uint8Array([5, 6]))
  await expect(read()).rejects.toThrow('recording')
  await expect(read()).rejects.toThrow('early')
})
