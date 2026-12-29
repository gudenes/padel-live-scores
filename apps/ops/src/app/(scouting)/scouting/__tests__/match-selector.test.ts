// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { it, expect, vi, afterEach } from 'vitest'
import { createElement, type ReactNode } from 'react'
import MatchTile from '../MatchTile'
import MatchFilters from '../MatchFilters'
import MatchPortrait from '../MatchPortrait'
import MatchPages from '../MatchPages'
import { catalogFilters } from '@/lib/scouting/match-catalog'
import type { MatchCardRow } from '../MatchCard'

vi.mock('../find-match-options', () => ({ findMatchOptions: vi.fn() }))
vi.mock('next/link', () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({ children, href, ...props }: { children: ReactNode; href: string; 'aria-label'?: string }) =>
    createElement('a', { href, 'aria-label': props['aria-label'] }, children),
}))
afterEach(cleanup)

it('counts the filtered matches and preserves the selection on page jumps', () => {
  const player = '3f700d1f-eb2b-41fb-a057-dd738bcd13fe'
  const filters = catalogFilters({ player, category: 'men', page: '2' })
  const view = render(createElement(MatchPages, { filters, total: 255 }))
  expect(screen.getByRole('status').textContent).toBe('25–48 of 255 matches')
  expect(screen.getByRole('navigation').textContent).toContain('Page 2 of 11')
  for (const [name, page] of [
    ['Next page', '3'],
    ['Last page', '11'],
  ]) {
    const href = screen.getByRole('link', { name }).getAttribute('href')!
    const params = new URL(href, 'https://local.test').searchParams
    expect(Object.fromEntries(params)).toMatchObject({ player, category: 'men', page })
  }
  view.rerender(createElement(MatchPages, { filters: { ...filters, page: 11 }, total: 255, bottom: true }))
  expect(screen.getByRole('status').textContent).toBe('241–255 of 255 matches')
  expect(screen.getByRole('button', { name: 'Next page' }).hasAttribute('disabled')).toBe(true)
})

it.each([0, 1, 24])('hides page controls for %i matches', (total) => {
  render(createElement(MatchPages, { filters: catalogFilters({}), total }))
  expect(screen.getByRole('status').textContent).toBe(total === 1 ? '1 match' : total + ' matches')
  expect(screen.queryByRole('navigation')).toBeNull()
})

it('keeps the flag when a player photo fails and omits unavailable flags', () => {
  const view = render(
    createElement(MatchPortrait, {
      name: 'Arturo Coello',
      photo: '/missing.png',
      country: 'ES',
      category: 'men',
    }),
  )
  fireEvent.error(view.container.querySelector('img[alt=""]')!)
  expect(screen.getByText('AC')).toBeTruthy()
  expect(screen.getByAltText('ES').getAttribute('src')).toBe('/flags/es.png')
  view.rerender(createElement(MatchPortrait, { name: 'Player TBC', country: 'XX' }))
  expect(view.container.querySelector('img')).toBeNull()
})

const row: MatchCardRow = {
  kind: 'match',
  match_id: 'test',
  source: 'video',
  has_scouting: false,
  document: null,
  revision: 0,
  updated_at: '',
  tournament_name: 'Premier Padel Finals',
  category: 'women',
  round: 'Final',
  match_status: 'finished',
  official_sets: [
    { a: 6, b: 4 },
    { a: 6, b: 2 },
  ],
  players: ['c', 'd', 'a', 'b'].map((id) => ({ id, name: 'Player ' + id })),
}
it('shows the tournament host and flag only when recorded', () => {
  const props = { user: { isViewer: true }, index: 0, returnTo: '/scouting' }
  const view = render(
    createElement(MatchTile, {
      ...props,
      row: { ...row, tournament_country: 'DE', tournament_name: 'GERMANY P2' },
    }),
  )
  expect(screen.getByText('Germany P2')).toBeTruthy()
  expect(screen.getByAltText('Germany').getAttribute('src')).toBe('/flags/de.png')
  expect(screen.getByText('Germany')).toBeTruthy()
  view.rerender(createElement(MatchTile, { ...props, row }))
  expect(screen.queryByAltText('Germany')).toBeNull()
  expect(screen.queryByText('Germany')).toBeNull()
})
it('maps official scores and winner to the saved team order, preserving viewer permissions', () => {
  const { container } = render(
    createElement(MatchTile, {
      row: { ...row, winner_pair: 1, player_ids: ['a', 'b', 'c', 'd'] },
      user: { isViewer: true },
      index: 0,
      returnTo: '/scouting?view=all',
    }),
  )
  expect(screen.getByText('Women')).toBeTruthy()
  const [first, second] = container.querySelectorAll('[data-winner]')
  expect(first.textContent).toContain('42')
  expect(second.getAttribute('data-winner')).toBe('true')
  expect(second.textContent).toContain('66')
  expect(screen.queryByRole('link', { name: 'Scout' })).toBeNull()
})
it('uses saved scores if official scores are missing', () => {
  const { container } = render(
    createElement(MatchTile, {
      row: {
        ...row,
        official_sets: [],
        has_scouting: true,
        cardSummary: {
          completed: true,
          failed: false,
          sets: [
            { a: 6, b: 1 },
            { a: 6, b: 3 },
          ],
        },
      },
      user: { isScouter: true },
      index: 0,
      returnTo: '/scouting?category=women',
    }),
  )
  expect(container.querySelector('[data-winner=true]')?.textContent).toContain('66')
  expect(container.querySelector('[data-winner=false]')?.textContent).toContain('13')
  expect(screen.getByRole('link', { name: 'Scout' }).getAttribute('href')).toContain('tab=live')
})

it('opens stats without losing the filtered return link and returns focus on Escape', () => {
  render(createElement(MatchTile, { row, index: 0, returnTo: '/scouting?page=2' }))
  const trigger = screen.getByRole('button', { name: 'Show match stats' })
  expect(screen.queryByRole('link', { name: 'Open match details' })).toBeNull()
  fireEvent.click(trigger)
  expect(screen.getByRole('link', { name: 'Open match details' }).getAttribute('href')).toBe(
    '/scouting/test/report?returnTo=%2Fscouting%3Fpage%3D2',
  )
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Back to match card' }))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement).toBe(trigger)
})

it('only previews on a sustained mouse hover and restores the score on exit', () => {
  vi.useFakeTimers()
  try {
    render(createElement(MatchTile, { row, index: 0, returnTo: '/scouting' }))
    const article = screen.getByRole('article')
    const flipped = () => article.getAttribute('data-flipped')
    fireEvent.pointerOver(article, { pointerType: 'touch' })
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(flipped()).toBe('false')
    fireEvent.pointerOver(article, { pointerType: 'mouse' })
    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(flipped()).toBe('false')
    act(() => {
      vi.advanceTimersByTime(450)
    })
    expect(flipped()).toBe('true')
    fireEvent.pointerLeave(article, { pointerType: 'mouse' })
    expect(flipped()).toBe('false')
  } finally {
    vi.useRealTimers()
  }
})

it('shows a version only beside completed scouting and keeps it available to screen readers', () => {
  const props = { index: 0, returnTo: '/scouting?ultra=1.4' }
  const cardSummary = { completed: true, failed: false, sets: [] }
  const match = { ...row, has_scouting: true, cardSummary }
  const view = render(createElement(MatchTile, { ...props, row: { ...match, ultraVersion: '1.4' } }))
  expect(screen.getByTitle('LabVision Ultra 1.4').textContent).toBe('v1.4')
  expect(screen.getByRole('button', { name: 'Show match stats' }).getAttribute('aria-description'))
    .toContain('Scouted · LabVision Ultra 1.4')
  view.rerender(createElement(MatchTile, { ...props, row: match }))
  expect(screen.getByText('Scouted')).toBeTruthy()
  expect(screen.queryByText('v1.4')).toBeNull()
})

it('applies versions from the drawer and clears incompatible scouting selections', () => {
  const apply = vi.fn()
  render(createElement(MatchFilters, {
    filters: catalogFilters({ scouting: 'unscouted', category: 'men', page: '3' }),
    players: [], events: [], apply, close: vi.fn(),
  }))
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  expect(screen.queryByRole('group', { name: 'Ultra version' })).toBeNull()
  click('With scouting')
  click('LabVision Ultra')
  click('Ultra 1.2')
  click('Apply filters')
  expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ ultra: '1.2', scouting: 'scouted', category: 'men', page: 1 }))
  click('In progress')
  click('Apply filters')
  expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ ultra: '', scouting: 'pending' }))
  expect(screen.queryByRole('group', { name: 'Ultra version' })).toBeNull()
  click('With scouting')
  click('LabVision Ultra')
  click('Ultra 1.4')
  click('Reset')
  click('Apply filters')
  expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ ultra: '', scouting: '' }))
})

it('reopens version links under With scouting and clears the version when All is selected', () => {
  const apply = vi.fn()
  render(createElement(MatchFilters, {
    filters: catalogFilters({ ultra: '1.4' }), players: [], events: [], apply, close: vi.fn(),
  }))
  const status = within(screen.getByRole('group', { name: 'Scouting status' }))
  expect(status.getByRole('button', { name: 'With scouting' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'Ultra 1.4' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(status.getByRole('button', { name: 'All' }))
  expect(screen.queryByRole('group', { name: 'Ultra version' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
  expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ ultra: '', scouting: '' }))
})

it('switches from a version to manual scouting without keeping a hidden Ultra filter', () => {
  const apply = vi.fn()
  render(createElement(MatchFilters, {
    filters: catalogFilters({ ultra: '1.4', page: '6' }), players: [], events: [], apply, close: vi.fn(),
  }))
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('Manual scouting')
  expect(screen.queryByRole('group', { name: 'Ultra version' })).toBeNull()
  click('Apply filters')
  expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({
    scouting: 'scouted', scoutSource: 'manual', ultra: '', page: 1,
  }))
  click('Without scouting')
  expect(screen.queryByRole('group', { name: 'Scouting source' })).toBeNull()
  click('Apply filters')
  expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ scouting: 'unscouted', scoutSource: '' }))
})
