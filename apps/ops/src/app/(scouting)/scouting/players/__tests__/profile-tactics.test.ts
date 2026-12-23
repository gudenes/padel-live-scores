// @vitest-environment jsdom
import { createElement } from 'react'
import { it, expect, afterEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { revealProfile } from '../profile-transition'
import ProfileTactics from '../ProfileTactics'

afterEach(cleanup)
const stats = {
  serves: 20,
  won: 12,
  doubleFaults: 2,
  shots: { volley: 10, lob: 4, return: 3, rulo: 2, smash: 1 },
  placement: { t: 1, middle: 3, wide: 6 },
}
it('uses only tagged serves for direction shares, and includes all service points in the result', () => {
  render(createElement(ProfileTactics, { stats }))
  const serve = within(screen.getByRole('region', { name: 'Serve direction' }))
  expect(serve.getByText('10%')).toBeTruthy()
  expect(serve.getByText('30%')).toBeTruthy()
  expect(serve.getAllByText('60%')).toHaveLength(2)
  expect(serve.getByText('12 / 20')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /All 5 types/ }))
  expect(screen.getByRole('button', { name: /Smash, 1 of 20 tagged shots, 5%/ })).toBeTruthy()
})
it('preserves actual results without inventing placement data', () => {
  render(
    createElement(ProfileTactics, {
      stats: { ...stats, shots: {}, placement: { t: 0, middle: 0, wide: 0 } },
    }),
  )
  expect(screen.getByText('Direction unrecorded')).toBeTruthy()
  expect(screen.getAllByText('—')).toHaveLength(3)
  expect(screen.getByText('60%')).toBeTruthy()
  expect(screen.getByText(/No shots tagged/)).toBeTruthy()
})

it('keeps small nonzero samples visible', () => {
  render(createElement(ProfileTactics, { stats: { ...stats, shots: { smash: 1, volley: 1000 } } }))
  expect(screen.getByText('<1%')).toBeTruthy()
  expect(screen.getByText('>99%')).toBeTruthy()
})
it('skips an aborted profile and commits reduced-motion navigation immediately', async () => {
  const commit = vi.fn()
  const controller = new AbortController()
  render(createElement('div', { 'data-player-preview': 'a' }))
  const transition = vi.fn()
  Object.defineProperty(document, 'startViewTransition', { value: transition, configurable: true })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  try {
    await revealProfile('a', commit, controller.signal)
    controller.abort()
    await revealProfile('a', commit, controller.signal)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(transition).not.toHaveBeenCalled()
  } finally {
    Reflect.deleteProperty(document, 'startViewTransition')
    vi.unstubAllGlobals()
  }
})

const source = { player: 'one', year: '2026', href: () => '/review/one' }
it('plots only mapped contacts, filters by type and switches back to the full sample', async () => {
  const locations = [
    { shot: 'volley', x: 5, y: 8, match: 'first', point: 'p' },
    { shot: 'smash', x: 1, y: 3, match: 'first', point: 'q' },
  ]
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ locations }) })),
  )
  try {
    render(createElement(ProfileTactics, { stats, court: source }))
    expect(await screen.findByText('1 tracked match')).toBeTruthy()
    expect(screen.getAllByRole('link')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Smash, 1 of 2 mapped shots, 50%/ }))
    expect(screen.getByRole('link').getAttribute('href')).toBe('/review/one')
    expect(screen.getByRole('link').querySelector('circle')?.getAttribute('cy')).toBe('157')
    fireEvent.click(screen.getByRole('button', { name: 'Shot mix' }))
    expect(screen.getByText('20')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
it('shows tagged shots without inventing positions if there is no tracking', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ locations: [] }) })),
  )
  try {
    render(createElement(ProfileTactics, { stats, court: source }))
    expect(await screen.findByText('No mapped shots for this period.')).toBeTruthy()
    expect(screen.getByText('20')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
it('ignores legacy return estimates and keeps the serve diagram illustrative without placement tags', async () => {
  const returns = [0.7, 2.1, 4, 5.1, 8, 10].map((x, i) => ({ x, y: 2, point: String(i), match: 'open' }))
  const fetchMap = vi.fn(async () => ({ ok: true, json: async () => ({ locations: [], returns }) }))
  vi.stubGlobal('fetch', fetchMap)
  try {
    const view = render(
      createElement(ProfileTactics, {
        stats: { ...stats, placement: { t: 0, middle: 0, wide: 0 } },
        court: source,
      }),
    )
    const serve = within(screen.getByRole('region', { name: 'Serve direction' }))
    expect(await screen.findByText('No mapped shots for this period.')).toBeTruthy()
    expect(serve.getByText('Direction unrecorded')).toBeTruthy()
    expect(serve.getAllByText('—')).toHaveLength(3)
    expect(serve.queryByRole('link')).toBeNull()
    fireEvent.click(serve.getByRole('button', { name: 'Left' }))
    expect(serve.getByRole('img', { name: /from the left side/ })).toBeTruthy()
    fireEvent.click(serve.getByRole('button', { name: 'Wide serve illustration' }))
    expect(serve.getByRole('button', { name: 'Wide serve illustration' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(serve.getByText('12 / 20')).toBeTruthy()
    view.rerender(createElement(ProfileTactics, { stats, court: source }))
    expect(serve.getByText('Recorded placements')).toBeTruthy()
    expect(serve.queryByRole('link')).toBeNull()
    expect(serve.getByRole('button', { name: 'Wide, 6 of 10 tagged serves' })).toBeTruthy()
    expect(fetchMap).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
