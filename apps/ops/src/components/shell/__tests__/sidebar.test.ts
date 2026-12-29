// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AppShell } from '../AppShell'

vi.mock('next/link', () => ({
  default: ({ children, prefetch: _prefetch, ...props }: { children: ReactNode; prefetch?: boolean }) =>
    createElement('a', props, children),
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/scouting/players' }))
vi.mock('@/lib/actions/sign-out', () => ({ signOutAction: vi.fn() }))
vi.mock('../usePendingCounts', () => ({ usePendingCounts: () => ({}) }))
vi.mock('../AnalysisTasks', () => ({ default: () => null }))
vi.mock('../CommandPalette', () => ({ CommandPalette: () => null }))

const page = { children: 'Directory' }

beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([false, true])('places Players before Matches in both sidebar sizes (scoped=%s)', (scoped) => {
  render(createElement(AppShell, { ...page, scoped }))
  const order = () =>
    screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('aria-label'))
      .filter((label) => label === 'Players' || label === 'Matches' || label === 'Shot Explorer')
  expect(order()).toEqual(['Players', 'Matches', 'Shot Explorer'])
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
  expect(order()).toEqual(['Players', 'Matches', 'Shot Explorer'])
  fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))
  expect(screen.getByRole('navigation').dataset.compact).toBe('false')
})

it('remembers the compact menu and keeps search and player navigation accessible', () => {
  const view = render(createElement(AppShell, page))
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
  expect(screen.getByRole('navigation').dataset.compact).toBe('true')
  expect(screen.getByRole('link', { name: 'Players' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByLabelText('Search admin')).toBeTruthy()
  view.unmount()
  render(createElement(AppShell, page))
  expect(screen.getByRole('button', { name: 'Expand sidebar' }).getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(screen.getByRole('button', { name: 'Catalogs' }))
  expect(screen.getByRole('navigation').dataset.compact).toBe('false')
  expect(screen.getByRole('link', { name: 'Player catalog' }).getAttribute('href')).toBe('/players')
})

it('keeps the compact scouting menu limited to authorized destinations', () => {
  render(createElement(AppShell, { ...page, scoped: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
  expect(screen.getByRole('link', { name: 'Matches' }).getAttribute('href')).toContain('/scouting')
  expect(screen.getByRole('link', { name: 'Players' }).getAttribute('href')).toBe('/scouting/players')
  expect(screen.queryByLabelText('Search admin')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Operations' })).toBeNull()
})

it.each([false, true])('shows contextual hints without expanding the menu (scoped=%s)', (scoped) => {
  render(createElement(AppShell, { ...page, scoped }))
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
  const link = screen.getByRole('link', { name: 'Players' })
  fireEvent.mouseEnter(link)
  expect(screen.getByRole('tooltip').textContent).toContain('compare players')
  expect(screen.getByRole('navigation').dataset.compact).toBe('true')
  fireEvent.mouseLeave(link)
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.focus(screen.getByRole('link', { name: 'Matches' }))
  expect(screen.getByRole('tooltip').textContent).toContain('scouting reports')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
})

it.each([false, true])(
  'replays the mark without replacing the logo button on quick toggles (scoped=%s)',
  (scoped) => {
    render(createElement(AppShell, { ...page, scoped }))
    const home = screen.getByRole('button', { name: 'Padel Labs' })
    expect(home.hasAttribute('href')).toBe(false)
    const wordmark = home.querySelector('.side-wordmark')
    expect(wordmark).toBeTruthy()
    let mark = home.querySelector('svg')
    for (const action of ['Collapse', 'Expand', 'Collapse', 'Expand']) {
      fireEvent.click(screen.getByRole('button', { name: action + ' sidebar' }))
      expect(screen.getByRole('button', { name: 'Padel Labs' })).toBe(home)
      expect(home.querySelector('.side-wordmark')).toBe(wordmark)
      expect(home.querySelector('svg')).not.toBe(mark)
      mark = home.querySelector('svg')
      expect(mark?.querySelectorAll('circle')).toHaveLength(7)
    }
  },
)

it.each([false, true])('reveals the invitation only after five recent logo taps (compact=%s)', (compact) => {
  render(createElement(AppShell, { ...page, scoped: compact }))
  if (compact) fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
  const logo = screen.getByRole('button', { name: 'Padel Labs' })
  const dialog = document.querySelector<HTMLDialogElement>('.labs-invite')!
  dialog.showModal = vi.fn(() => {
    dialog.open = true
  })
  dialog.close = vi.fn(() => {
    dialog.open = false
  })
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100)
  const tap = () => fireEvent.click(logo.querySelector('svg')!)
  for (let i = 0; i < 4; i++) tap()
  expect(dialog.showModal).not.toHaveBeenCalled()
  clock.mockReturnValue(4101)
  tap()
  expect(dialog.open).toBe(false)
  for (let i = 0; i < 4; i++) tap()
  expect(dialog.showModal).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('dialog', { name: 'Congratulations!' })).toBe(dialog)
  const connect = screen.getByRole('link', { name: 'Connect on LinkedIn' })
  expect(connect.getAttribute('href')).toBe('https://www.linkedin.com/company/padel-labs')
  expect(connect.getAttribute('target')).toBe('_blank')
  expect(connect.getAttribute('rel')).toContain('noopener')
  fireEvent.click(screen.getByRole('button', { name: 'Maybe later' }))
  expect(dialog.open).toBe(false)
  for (let i = 0; i < 4; i++) tap()
  expect(dialog.open).toBe(false)
  tap()
  expect(dialog.showModal).toHaveBeenCalledTimes(2)
  fireEvent.click(dialog)
  expect(dialog.open).toBe(false)
  expect(screen.getByRole('navigation').dataset.compact).toBe(String(compact))
})

it.each([false, true])('only shows Scouting Office in the admin menu (scoped=%s)', (scoped) => {
  render(createElement(AppShell, { ...page, scoped }))
  const office = screen.queryByRole('link', { name: 'Scouting Office' })
  if (scoped) expect(office).toBeNull()
  else expect(office?.getAttribute('href')).toBe('/office')
})
