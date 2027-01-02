import { expect, it, vi } from 'vitest'
import { candidates, height, planCamera, width } from '../ball-path'
import { cameraCenter, type Assets, type Edit } from '../reel-model'
import { paint, type Graphics } from '../reel-render'

vi.mock('../reel-artwork', async importOriginal => ({
  ...await importOriginal<typeof import('../reel-artwork')>(), paintArtwork: vi.fn(),
}))

it('detects a moving yellow ball in reference coordinates and ignores stationary logos', () => {
  const bg = new Uint8ClampedArray(width * height * 4)
  bg.set([210, 230, 40, 255], 4 * (width * 160 + 520))
  const frame = bg.slice()
  frame.set([210, 230, 40, 255], 4 * (width * 150 + 380))
  expect(candidates(bg, frame, bg)).toEqual([expect.objectContaining({ x: 951.25, y: 376.25 })])
  expect(candidates(frame, frame, frame)).toEqual([])
})

const rally = Array.from({ length: 90 }, (_, i) => [{ x: 500 + i * 10, y: 500 - i * 2, score: 3 }])

it('tracks a continuous flight through a short occlusion and competing highlights', () => {
  const frames = rally.map((row, i) => i >= 45 && i < 49 ? [] :
    [...row, { x: i % 2 ? 1600 : 350, y: 790, score: 2 }])
  const path = planCamera(frames, 300, 390)!
  expect(path.gap).toBeCloseTo(4 / 30)
  expect(path.center).toHaveLength(90)
  expect(cameraCenter(path, 389, 420) - cameraCenter(path, 300, 420)).toBeGreaterThan(600)
  for (const [i, [ball]] of rally.entries()) {
    expect(Math.abs(path.center[i] - ball.x)).toBeLessThan(318)
  }
  expect(cameraCenter(path, 290, 420)).toBe(path.center[0])
  expect(cameraCenter(path, 470, 480)).toBe(960)
})

it('rejects missing footage, flickering fixed highlights and prolonged loss of the ball', () => {
  expect(planCamera([], 0, 0)).toBeNull()
  expect(planCamera(rally.map(() => [{ x: 500, y: 500, score: 4.5 }]), 0, 90)).toBeNull()
  expect(planCamera(rally.map((row, i) => i >= 55 ? [] : row), 0, 90)).toBeNull()
})

const data: Assets = { fullCourtOnly: true, bytes: 42, first: 0, serve: 30, finish: 120 }
const edit: Edit = { from: 0, to: 150, framing: 'follow', header: 'off', audio: true, camera: planCamera(rally, 30, 120)! }
function crop(frame: number, settings: Edit, assets: Assets = data, remaining = 0) {
  const draw = vi.fn()
  paint({ fillRect: vi.fn() } as unknown as CanvasRenderingContext2D,
    draw, frame, assets, {} as Graphics, settings, remaining)
  return draw.mock.calls[0]
}

it('uses the calculated camera in portrait and wider framing, keeping the held frame still', () => {
  expect(crop(30, edit)[0]).toBeGreaterThan(crop(119, edit)[0])
  expect(crop(60, edit, data, 90)).toEqual(crop(60, edit, data, 1))
  const wider = { ...edit, framing: 'wider' } as const
  expect(crop(30, wider)[0]).toBeGreaterThan(crop(119, wider)[0])
  expect(crop(30, wider)[2]).toBeLessThan(crop(30, edit)[2])
})

it('honours full court and gives the verified camera priority when available', () => {
  const full = { ...edit, framing: 'full' } as const
  expect(crop(30, full)).toEqual(crop(119, full))
  expect(crop(30, full)[2]).toBe(1080)
  const saved = { ...data, fullCourtOnly: false, center: Array(165).fill(960), gap: 0,
    before: '', after: '', mask: '' } as const
  expect(crop(30, edit, saved)).toEqual(crop(119, edit, saved))
})
