import { afterEach, expect, it, vi } from 'vitest'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import type { Clip } from '../catalog'
import { outroMotion, paintArtwork } from '../reel-artwork'
import { defaultFollow, displayHandle, durations, outro } from '../reel-follow'
import type { Quiz } from '../reel-quiz'
import { type Edit, footageEnd, reelEnd, bounds, cameraCenter, endingLimit, preset, showResult, verifiedCamera } from '../reel-model'
import { readRange } from '../reel-render'
import { GET } from '../reel/route'
import { savedLabCamera } from '../lab-tracking'
const { auth, recording, reelSource } = vi.hoisted(() => ({
  auth: vi.fn(),
  recording: vi.fn(),
  reelSource: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('../data', () => ({ recording }))
vi.mock('../lab-tracking', () => ({ savedLabCamera: vi.fn(async () => null) }))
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

it('extends real footage within the recording and leaves a gap before the next serve', () => {
  const extended = {...camera, endingLimit: endingLimit(400, 30, 25), center:Array(345).fill(1270)}
  expect(preset(extended,clip,'Full rally')).toEqual({from:100, to:490})
  expect(preset(extended,clip,'Full rally',45).to).toBe(445)
  expect(preset(extended,clip,'Full rally',60).to).toBe(460)
  expect(preset(extended,clip,'Full rally',120).to).toBe(520)
  expect(endingLimit(400,0)).toBe(45)
  expect(endingLimit(400,16)).toBe(80)
  expect(endingLimit(400,30,16)).toBe(65)
  expect(cameraCenter(extended,400,490)).toBe(1270)
  expect(cameraCenter(extended,440,490)).toBeLessThan(1270)
  expect(cameraCenter(extended,480,490)).toBe(960)
  expect(cameraCenter(extended,440,445)).toBe(1270)
})

it('loads the local transparent logo alongside the match graphics', async () => {
  const { graphics } = await import('../reel-render')
  const sources: string[] = []
  vi.stubGlobal('Image', class {
    src = ''
    async decode() { sources.push(this.src) }
  })
  vi.stubGlobal('document', { fonts: { load: vi.fn() } })
  await graphics({ ...camera, bytes: 60, before: 'before', after: 'after', mask: 'mask' })
  expect(sources).toEqual(['before', 'after', 'mask', '/brand/padelnachos-horizontal.png', '/brand/padelnachos-wordmark.png'])
})

it('adds the entire card after the quiz without taking any frames from the answer', () => {
  const edit: Edit = { from: 30, to: 390, framing: 'follow', audio: true, header: 'tournament' }
  for (const duration of durations) {
    const card = outro({ ...defaultFollow, duration }, 'en')
    const quiz = { hold: 90, contact: 360 } as Quiz
    expect(reelEnd({ ...edit, outro: card })).toBe(390 + 30 * duration)
    expect(footageEnd({ ...edit, quiz, outro: card })).toBe(480)
    expect(reelEnd({ ...edit, quiz, outro: card })).toBe(480 + 30 * duration)
    expect(reelEnd({ ...edit, quiz })).toBe(480)
  }
})

it('clears space in the footer first and keeps the mark settled after its entrance', () => {
  expect(outroMotion(-1)).toEqual({ lift: 0, mark: 0 })
  expect(outroMotion(5).lift).toBeGreaterThan(0)
  expect(outroMotion(5).mark).toBe(0)
  expect(outroMotion(20)).toEqual({ lift: 1, mark: 1 })
  expect(outroMotion(149)).toEqual(outroMotion(20))
})

it('accepts a pasted Instagram username with or without the at sign and rejects malformed handles', () => {
  expect(displayHandle(' Padel.lab_2 ')).toBe('@Padel.lab_2')
  expect(displayHandle('@foo')).toBe('@foo')
  expect(displayHandle('a'.repeat(30))).toBe('@' + 'a'.repeat(30))
  for (const bad of ['', '@', '@@abc', 'a b', '.a', 'foo.', 'a..b', 'instagram.com/abc', 'a'.repeat(31)]) {
    expect(displayHandle(bad)).toBeNull()
  }
})

it('keeps logo and handle independent of localized and custom messages', () => {
  expect(outro(defaultFollow, 'en')).toEqual({
    logo: true, duration: 3.5, message: 'Follow for more', handle: undefined,
  })
  expect(outro({ ...defaultFollow, brand: 'handle' }, 'es')).toMatchObject({
    logo: false, handle: '@padelnachos', message: 'Síguenos para más',
  })
  const custom = { ...defaultFollow, handle: 'club', messages: { es: ' ¿Cómo lo hizo? ' } }
  expect(outro({ ...custom, brand: 'both' }, 'es')).toMatchObject({
    logo: true, handle: '@club', message: '¿Cómo lo hizo?',
  })
  expect(outro({ ...custom, brand: 'off' }, 'es')).toBeUndefined()
})

it('draws a single integrated @ wordmark beneath both clips and quiz answers, only during the ending', () => {
  const logo = { naturalWidth: 5051, naturalHeight: 1393 } as HTMLImageElement
  const brand = { logo, wordmark: { naturalWidth: 5345, naturalHeight: 721 } as HTMLImageElement }
  const mark = vi.fn(), text = vi.fn(), translate = vi.fn()
  const surface = {
    canvas: { width: 2160, height: 3840 }, drawImage: mark, fillText: text, translate,
    measureText: () => ({ width: 75 }), createLinearGradient: () => ({ addColorStop: vi.fn() }),
    scale: vi.fn(), clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), fillRect: vi.fn(),
    beginPath: vi.fn(), arc: vi.fn(), stroke: vi.fn(), fill: vi.fn(),
  }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => surface }) })
  const ctx = { canvas: { width: 1080, height: 1920 }, drawImage: vi.fn() } as unknown as CanvasRenderingContext2D
  const quiz = { freeze: 180, contact: 210, choices: ['Yes', 'No'], correct: 0 } as Quiz
  for (const q of [undefined, quiz]) {
    const edit: Edit = { from: 30, to: 300, framing: 'follow', audio: true, header: 'off',
      quiz: q, outro: outro(defaultFollow, 'es') }
    mark.mockClear()
    paintArtwork(ctx, edit, 299, 0, brand, -1)
    expect(mark).not.toHaveBeenCalled()
    translate.mockClear()
    text.mockClear()
    paintArtwork(ctx, edit, 299, 0, brand, 60)
    expect(mark).toHaveBeenCalledTimes(1)
    const [image, x, y, width, height] = mark.mock.calls[0]
    expect(image).toBe(brand.wordmark)
    expect(x + width / 2).toBe(0)
    expect(width / height).toBeCloseTo(brand.wordmark.naturalWidth / brand.wordmark.naturalHeight)
    expect(translate.mock.calls[0][1] + y).toBeGreaterThan(1480)
    expect(width).toBeLessThan(580)
    const message = text.mock.calls.find(([value]) => value === 'Síguenos para más')
    expect(message?.[2]).toBeGreaterThan(y + height)
    expect(text.mock.calls.map(([value]) => value)).not.toContain('@')
    expect(surface.fillRect.mock.calls.some(([, y]) => y === 130)).toBe(false)
    expect(surface.arc.mock.calls.some(([, y]) => y === 132)).toBe(false)
    if (q) expect(text.mock.calls.map(([value]) => value)).toContain('Yes')
  }
})

it('uses only current rally times in full court when tracking is missing or stale', async () => {
  const id = '00000000-0000-0000-0000-000000000001'
  const req = new Request(`https://example.test/scouting/shot-explorer/reel?video=${id}&match=${id}&revision=1&point=1&rally=r`)
  auth.mockResolvedValue({ user: { id: 'viewer', isViewer: true } })
  const record = {
    bytes: 60, duration_seconds: 24,
    timeline: [{ id:'r', number:1, player:2, shot:'return', outcome:'winner', winner:'b', before:{sets:[{}]} },
      { id:'next', number:2 }],
    document: { rallies: [{ id:'r', point:{}, start:{time:0.5}, end:{time:6},
      observations:{ serve:{ player:0,t:0.5 } }, touches:[{player:2,order:[],snapshot:{time:3}}] },
      { id:'next', start:{time:8} }] },
  }
  recording.mockResolvedValue(record)
  const load = vi.fn()
  reelSource.mockResolvedValueOnce(null).mockResolvedValueOnce({ bytes: 100, points: 2, load })
  for (let i = 0; i < 2; i++) {
    const response = await GET(req)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const data = await response.json()
    expect(data).toEqual({ fullCourtOnly: true, bytes: 60, first: -15, serve: 15, finish: 180, endingLimit: 45 })
    expect(bounds(data, { point: { start: 0.5, end: 6 }, time: 3 } as Clip).low).toBe(0)
  }
  expect(load).not.toHaveBeenCalled()
  reelSource.mockResolvedValue(null)
  const labVision = { first: 15, finish: 180, center: Array(165).fill(700), gap: 0 }
  vi.mocked(savedLabCamera).mockResolvedValueOnce(labVision)
  expect((await (await GET(req)).json()).labVision).toEqual(labVision)
  vi.mocked(savedLabCamera).mockRejectedValueOnce(Error('timeout'))
  expect((await (await GET(req)).json()).trackingUnavailable).toBe(true)
  recording.mockResolvedValue({ ...record, document: { rallies: [] } })
  expect((await GET(req)).status).toBe(409)
})
