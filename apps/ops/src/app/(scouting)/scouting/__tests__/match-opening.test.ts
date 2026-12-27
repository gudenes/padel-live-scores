// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { it, expect, vi, afterEach } from 'vitest'
import { MatchOpening, useMatchOpening } from '../MatchOpening'

let path = '/scouting'
vi.mock('next/navigation', () => ({ usePathname: () => path }))
afterEach(() => {
  cleanup()
  path = '/scouting'
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Actions() {
  const transition = useMatchOpening()
  return createElement(
    'main',
    { className: 'main', 'data-match-grid': '' },
    createElement(
      'button',
      {
        'data-match-id': 'a',
        onClick: (e: React.MouseEvent<HTMLButtonElement>) =>
          transition?.begin(
            {
              id: 'a',
              tournament: 'Premier Padel Finals',
              round: 'Final',
              people: ['Agustin Tapia', 'Arturo Coello', 'Juan Lebron', 'Leo Augsburger'].map((name) => ({
                name,
              })),
            },
            e.currentTarget,
            '/scouting/a/report',
          ),
      },
      'Open',
    ),
    createElement('button', { onClick: () => transition?.preparing('a') }, 'Prepare'),
    createElement('button', { onClick: () => transition?.ready('b') }, 'Unrelated report'),
    createElement('button', { onClick: () => transition?.ready('a') }, 'Report ready'),
  )
}

function open(reduced = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  const view = render(createElement(MatchOpening, null, createElement(Actions)))
  const main = screen.getByRole('main')
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(80, 60, 1060, 900))
  const button = screen.getByText('Open')
  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 300, 275, 275))
  fireEvent.click(button)
  return (next: string) => {
    path = next
    view.rerender(createElement(MatchOpening, null, createElement(Actions)))
  }
}

it('expands from the selected card and reveals only its own report', () => {
  vi.useFakeTimers()
  open()
  const stage = screen.getByRole('status')
  expect(stage.style.getPropertyValue('--crop')).toBe('240px 765px 385px 20px')
  expect(stage.textContent).toContain('PADEL LABS.')
  expect(stage.textContent).toContain('Premier Padel Finals')
  expect(stage.textContent).toContain('Arturo Coello')
  expect(stage.querySelectorAll('[data-match-portrait]')).toHaveLength(4)
  expect(stage.querySelectorAll('svg circle')).toHaveLength(7)
  expect(stage.textContent).not.toContain('Games won')
  fireEvent.click(screen.getByText('Unrelated report'))
  expect(stage.getAttribute('data-ready')).toBe('false')
  fireEvent.click(screen.getByText('Report ready'))
  expect(stage.getAttribute('data-ready')).toBe('true')
  act(() => {
    vi.advanceTimersByTime(900)
  })
  expect(screen.queryByRole('status')).toBeNull()
})

it('skips the expansion for reduced motion', () => {
  open(true)
  expect(screen.queryByRole('status')).toBeNull()
})

it('clears the overlay when navigating back during loading', () => {
  open()
  expect(screen.getByRole('status')).toBeTruthy()
  fireEvent.popState(window)
  expect(screen.queryByRole('status')).toBeNull()
})

it('tracks report preparation and folds back into the restored card position', () => {
  vi.useFakeTimers()
  const navigate = open()
  expect(screen.getByRole('status').textContent).toContain('Opening match…')
  navigate('/scouting/a/report')
  expect(screen.getByRole('status').textContent).toContain('Loading match data…')
  fireEvent.click(screen.getByText('Prepare'))
  expect(screen.getByRole('status').textContent).toContain('Preparing match insights…')
  fireEvent.click(screen.getByText('Report ready'))
  act(() => {
    vi.advanceTimersByTime(300)
  })
  expect(screen.queryByRole('status')).toBeNull()
  vi.mocked(screen.getByText('Open').getBoundingClientRect).mockReturnValue(new DOMRect(400, 200, 275, 275))
  fireEvent.popState(window)
  navigate('/scouting')
  expect(screen.getByRole('status').getAttribute('data-motion')).toBe('waiting')
  expect(screen.getByRole('status').textContent).toContain('Leo Augsburger')
  act(() => {
    vi.advanceTimersByTime(64)
  })
  expect(screen.getByRole('status').getAttribute('data-motion')).toBe('closing')
  expect(screen.getByRole('status').style.getPropertyValue('--crop')).toBe('140px 465px 485px 320px')
  act(() => {
    vi.advanceTimersByTime(600)
  })
  expect(screen.queryByRole('status')).toBeNull()
})

it('dismisses the loading animation with Escape and ignores a late completion', () => {
  open()
  expect(screen.getByRole('status')).toBeTruthy()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByText('Report ready'))
  expect(screen.queryByRole('status')).toBeNull()
})

it('uncovers the report if it never signals readiness', () => {
  vi.useFakeTimers()
  const navigate = open()
  navigate('/scouting/a/report')
  expect(screen.getByRole('status').textContent).toContain('Loading match data…')
  act(() => {
    vi.advanceTimersByTime(10000)
  })
  expect(screen.queryByRole('status')).toBeNull()
})
