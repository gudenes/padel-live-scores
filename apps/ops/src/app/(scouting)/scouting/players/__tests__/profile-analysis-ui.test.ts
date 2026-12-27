// @vitest-environment jsdom
import { createElement as h } from 'react'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ProfileTabs from '../analysis/ProfileTabs'
import SmashConversion from '../analysis/SmashConversion'
import { summarizeProfile } from '@/lib/scouting/intelligence/profile-analysis'

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true })
})
afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

function profile(player: string, year: string) {
  return h(ProfileTabs, {
    key: player + year,
    player,
    year,
    archive: null,
    children: h('p', null, 'Season form'),
  })
}
it('loads only on demand, reuses one response across tabs, and clears it on a player change', async () => {
  const send = vi
    .fn()
    .mockImplementation(async () =>
      Response.json({ ...summarizeProfile([]), source: 'Match details', partial: false }),
    )
  vi.stubGlobal('fetch', send)
  const { rerender } = render(profile('p1', '2026'))
  expect(send).not.toHaveBeenCalled()
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Overview' }), { key: 'ArrowRight' })
  expect(await screen.findByText(/No scored rallies/)).toBeTruthy()
  expect(send.mock.calls[0][0]).toContain('player=p1&year=2026&analysis=1')
  fireEvent.click(screen.getByRole('tab', { name: 'Movement' }))
  expect(screen.getByText(/No published movement/)).toBeTruthy()
  expect(send).toHaveBeenCalledTimes(1)
  rerender(profile('p2', '2025'))
  expect(await screen.findByText(/No published movement/)).toBeTruthy()
  expect(send.mock.calls[1][0]).toContain('player=p2&year=2025&analysis=1')
  rerender(profile('', '2025'))
  expect(screen.queryByRole('tablist')).toBeNull()
  expect(screen.getByText('Season form')).toBeTruthy()
})
it('recovers after a failed request and keeps saved shot analysis available', async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ ...summarizeProfile([]), source: 'Match details', partial: true }),
    )
  vi.stubGlobal('fetch', send)
  render(profile('p1', ''))
  fireEvent.click(screen.getByRole('tab', { name: 'Shot patterns' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/No tagged shots/)).toBeTruthy()
  expect(screen.getByText(/Coverage may be incomplete/)).toBeTruthy()
})
it('renders a shot map without video and only ranks adequately sampled zones', () => {
  const attempts = Array.from({ length: 30 }, (_, i) => ({
    match: 'm',
    stage: 'Final',
    point: i + 1,
    contact: 4,
    kind: 'power',
    result: i < 15 ? 'winner' : 'continued',
    won: i < 15,
    cell: i < 15 ? 0 : 8,
    x: i < 15 ? 2 : 9,
    depth: i < 15 ? 1 : 8,
  }))
  const { container, rerender } = render(h(SmashConversion, { attempts }))
  expect(screen.getByText('Smash locations')).toBeTruthy()
  expect(container.querySelector('video,iframe')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Zone analysis' }))
  expect(screen.getByText(/Best zone/)).toBeTruthy()
  rerender(h(SmashConversion, { attempts: attempts.slice(1) }))
  expect(screen.queryByText(/Best zone/)).toBeNull()
  expect(screen.getByText(/Ranking needs/)).toBeTruthy()
})
