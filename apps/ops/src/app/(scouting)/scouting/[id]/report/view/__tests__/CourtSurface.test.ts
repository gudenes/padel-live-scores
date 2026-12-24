// @vitest-environment jsdom
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { it, expect, afterEach, vi } from 'vitest'
import { effortChart } from '@/lib/scouting/movement-report'
import type { MotionSample, Sprint } from '@/lib/scouting/movement-efforts'
import {
  courtGrid,
  elevations,
  resolution,
  startCell,
  defaultCamera,
  courtProjection,
} from '../court-density'
import CourtSurface from '../CourtSurface'
import { moveCamera } from '../CourtView'
import SprintCourt from '../SprintCourt'
afterEach(cleanup)

const sprint = (start: number, distance: number, from: [number, number]): Sprint => ({
  start,
  end: start + 1,
  from,
  to: [5, 13],
  distance,
  direction: 'Toward net',
  peak: 16,
})
const sprints = [sprint(1, 4, [2.2, 17]), sprint(12, 6, [7.8, 3]), sprint(25, 7, [-0.3, 15])]
const data = { sprints, heat: { '2,17': 5, '7,2': 8 }, peaks: { 72: [4, 8] as [number, number] } }
it('combines ends, excludes off-court starts and compares actual distances in the same starting area', () => {
  expect(startCell(sprints[0])).toBe(startCell(sprints[1]))
  expect(startCell(sprints[2])).toBe(-1)
  expect(courtGrid('Sprint length', data).cells[16]).toEqual({ count: 2, value: 5 })
  expect(courtGrid('Sprint starts', data).max).toBe(2)
  expect(courtGrid('Time on court', data).cells[72].value).toBe(13)
  expect(courtGrid('Acceleration', data).max).toBe(4)
  expect(courtGrid('Braking', data).max).toBe(8)
  expect(courtGrid('Sprint length', { ...data, sprints: [] }).peak).toBe(-1)
})
it('keeps elevations bounded and anchored to the measured values at cell centres', () => {
  const field = elevations(courtGrid('Sprint length', data))
  expect(Math.min(...field)).toBe(0)
  expect(Math.max(...field)).toBe(1)
  expect(field[resolution * 0.7 * (resolution + 1) + resolution * 0.3]).toBe(1)
  expect(field[0]).toBe(0)
})
it('saves all curved path samples and observed spatial extrema inside the selected window only', () => {
  const samples: MotionSample[] = Array.from({ length: 8 }, (_, i) => ({
    x: 2.1 + i * 0.1,
    y: 17.2 + i * i * 0.01,
    time: i * 0.1,
    start: i * 0.1,
    end: i * 0.1,
    speed: 14,
    acceleration: i === 0 ? -8 : i === 7 ? 10 : 4,
    run: 1,
  }))
  const e = effortChart(samples, [{ start: 0, end: 0.65 }])
  expect(e.sprints[0].path).toHaveLength(7)
  expect(e.peaks[72]).toEqual([4, 8])
  const { from, to, distance } = e.sprints[0]
  expect(distance).toBeGreaterThan(Math.hypot(to[0] - from[0], to[1] - from[1]))
})
it('traces a hovered sprint, pins the longest run and clears it without losing the other routes', () => {
  const visible = sprints.slice(0, 2)
  const { container } = render(
    createElement(SprintCourt, { sprints: visible, visible, filtered: false, clear: () => {} }),
  )
  expect(screen.queryByRole('button', { name: 'Play sprints' })).toBeNull()
  const direction = screen.getByRole('button', { name: 'Toward net 2' })
  fireEvent.pointerEnter(direction)
  expect(container.querySelectorAll('.sc-preview')).toHaveLength(2)
  fireEvent.pointerLeave(direction)
  const hits = container.querySelectorAll('.sc-hit')
  expect(hits.length).toBe(2)
  fireEvent.pointerEnter(hits[0])
  expect(container.querySelector('.sc-trace')).toBeTruthy()
  expect(screen.getByText('1.0 m shorter than average')).toBeTruthy()
  fireEvent.pointerLeave(hits[0])
  fireEvent.click(screen.getByRole('button', { name: 'Longest · 6.0 m' }))
  expect(screen.getByText('1.0 m longer than average')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show all sprints' }))
  expect(container.querySelector('.sc-trace')).toBeNull()
  expect(container.querySelectorAll('.sc-hit')).toHaveLength(2)
})

it('flags a run that crosses the court boundary and retains its saved length', () => {
  const runs = [{ ...sprints[0], distance: 8.7, to: [2, 9.3] as [number, number] }]
  render(createElement(SprintCourt, { sprints: runs, visible: runs, filtered: false, clear: () => {} }))
  fireEvent.click(screen.getByRole('button', { name: 'Next run →' }))
  expect(screen.getByText(/Distance includes the full tracked path/)).toBeTruthy()
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toContain('8.7 metres')
})

it('pans in both axes without rotating, and keeps tilt and translation inside their limits', () => {
  const offset = moveCamera(defaultCamera, true, 0.1, -0.2)
  expect(offset).toEqual({ ...defaultCamera, x: 0.1, y: -0.2 })
  const turned = moveCamera(offset, false, 0.2, 1)
  expect(turned).toEqual({ ...offset, angle: defaultCamera.angle + 1, pitch: 0.9 })
  expect(moveCamera(turned, true, 2, -2)).toEqual({ ...turned, x: 0.41, y: -0.41 })
  expect(moveCamera(turned, false, 0, -2).pitch).toBe(0.16)
})

it('scrubs each distance bar and returns to a pinned run after previewing another', () => {
  const { container } = render(
    createElement(SprintCourt, { sprints, visible: sprints, filtered: false, clear: () => {} }),
  )
  const slider = screen.getByRole('slider')
  const rect = vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 0, 300, 30))
  fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider.getAttribute('aria-valuetext')).toContain('4.0 metres')
  fireEvent(slider, new MouseEvent('pointermove', { bubbles: true, clientX: 282 }))
  expect(slider.getAttribute('aria-valuetext')).toContain('7.0 metres')
  expect(container.querySelector('.sc-bubble')?.textContent).toBe('7.0 m')
  fireEvent.pointerLeave(slider)
  expect(slider.getAttribute('aria-valuetext')).toContain('4.0 metres')
  fireEvent.click(slider, { detail: 1, clientX: 180 })
  expect(slider.getAttribute('aria-valuetext')).toContain('6.0 metres')
  rect.mockRestore()
})

it('moves the measured peak with pointer drags, Shift and reset', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  let paint: FrameRequestCallback = () => {}
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    paint = fn
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  const context = new Proxy(
    { measureText: () => ({ width: 30 }) },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  )
  try {
    const { container, unmount } = render(createElement(CourtSurface, data))
    const canvas = screen.getByRole('img')
    Object.defineProperties(canvas, {
      clientWidth: { value: 600 },
      clientHeight: { value: 400 },
      setPointerCapture: { value: vi.fn() },
    })
    const badge = container.querySelector<HTMLElement>('.cs-probe')!
    const point = () => {
      paint(0)
      return [parseFloat(badge.style.left), parseFloat(badge.style.top)]
    }
    const drag = (shiftKey: boolean) => {
      for (const [type, clientX, clientY] of [
        ['pointerdown', 100, 100],
        ['pointermove', 160, 140],
        ['pointerup', 160, 140],
      ] as const)
        fireEvent(canvas, new MouseEvent(type, { bubbles: true, button: 0, shiftKey, clientX, clientY }))
    }
    const [x, y] = point()
    expect(Number.isFinite(x + y)).toBe(true)
    drag(true)
    expect(point()[0]).toBeCloseTo(x + 60)
    expect(point()[1]).toBeCloseTo(y + 40)
    drag(false)
    expect(point()).not.toEqual([x + 120, y + 80])
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }))
    expect(point()).toEqual([x, y])
    drag(false)
    expect(point()).not.toEqual([x, y])
    unmount()
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('projects sprints onto the court floor and distinguishes taps from camera drags', () => {
  let resize = () => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  let paint: FrameRequestCallback = () => {}
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    paint = fn
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  const context = new Proxy(
    { measureText: () => ({ width: 30 }) },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  )
  const sharedCamera = { current: { ...defaultCamera, angle: 2.1, zoom: 1.13 } }
  const runs = [sprints[0]]
  try {
    const { container, unmount } = render(
      createElement(SprintCourt, {
        sharedCamera,
        sprints: runs,
        visible: runs,
        filtered: false,
        clear: () => {},
      }),
    )
    const svg = screen.getByRole('img')
    const hit = container.querySelector('.sc-hit')!
    for (const element of [svg, ...container.querySelectorAll('canvas')]) {
      Object.defineProperties(element, {
        clientWidth: { value: 480 },
        clientHeight: { value: 360 },
        setPointerCapture: { value: vi.fn() },
      })
    }
    const position = () => {
      const { project } = courtProjection(480, 360, sharedCamera.current)
      return 'M' + project(2.2 / 10, 0.7).join(' ') + 'L' + project(0.5, 0.3).join(' ')
    }
    const pointer = (type: string, x: number, y: number) =>
      fireEvent(hit, new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }))
    // jsdom starts at zero size. Notify the observer after laying out the test court.
    act(() => {
      resize()
      paint(0)
    })
    const initial = hit.getAttribute('d')
    expect(initial).toBe(position())
    pointer('pointerdown', 100, 125)
    pointer('pointermove', 140, 165)
    pointer('pointerup', 140, 165)
    act(() => paint(0))
    expect(container.querySelector('.sc-trace')).toBeNull()
    expect(hit.getAttribute('d')).not.toBe(initial)
    expect(hit.getAttribute('d')).toBe(position())
    pointer('pointerdown', 130, 115)
    pointer('pointerup', 130, 115)
    expect(container.querySelector('.sc-trace')?.getAttribute('d')).toBe(position())
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    act(() => paint(0))
    expect(container.querySelector('.sc-trace')?.getAttribute('d')).toBe(position())
    expect(hit.getAttribute('d')).toBe(position())
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }))
    act(() => paint(0))
    expect(sharedCamera.current).toEqual(defaultCamera)
    expect(hit.getAttribute('d')).toBe(position())
    unmount()
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
