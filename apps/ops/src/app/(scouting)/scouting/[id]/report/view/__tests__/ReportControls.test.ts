// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ReportControls, { ReportSubtabs } from '../ReportControls'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function setup() {
  const changeTab = vi.fn(),
    changeScope = vi.fn()
  const scrollBy = vi.fn(),
    animate = vi.fn(() => ({ cancel: vi.fn() }))
  const view = (tab = 'Overview', scope = 'all') =>
    createElement(
      'main',
      { className: 'main' },
      createElement('section', null, 'Scorecard'),
      createElement(ReportControls, {
        tabs: ['Overview', 'Players', 'Video review'],
        tab,
        changeTab,
        scopes: ['all', '1', '2'],
        scope,
        changeScope,
        caption: 'Observed points',
        score: '7–6',
      }),
      createElement('div', { className: 'tabContent' }, 'Report'),
    )
  const { rerender, container } = render(view())
  const main = screen.getByRole('main')
  main.scrollBy = scrollBy
  const anchor = container.querySelector<HTMLElement>('.report-anchor')!
  anchor.getBoundingClientRect = () => ({ top: -300 }) as DOMRect
  const panel = screen.getByText('Report')
  panel.animate = animate as unknown as typeof panel.animate
  return {
    changeTab,
    changeScope,
    scrollBy,
    animate,
    main,
    update: (tab: string, scope?: string) => rerender(view(tab, scope)),
  }
}

it('pins the summary in the existing row without replacing the controls', () => {
  let pin!: (top: number, visible: boolean) => void
  const disconnect = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        pin = (top, visible) =>
          callback(
            [
              {
                boundingClientRect: { top },
                rootBounds: { top: 72 },
                isIntersecting: visible,
              } as IntersectionObserverEntry,
            ],
            this as unknown as IntersectionObserver,
          )
      }
      observe() {}
      disconnect = disconnect
    },
  )
  const { main } = setup()
  const controls = main.querySelector('.report-controls')
  const original = screen.getByRole('button', { name: 'Set 2' })
  pin(700, false)
  expect(controls?.hasAttribute('data-pinned')).toBe(false)
  pin(30, false)
  expect(controls?.hasAttribute('data-pinned')).toBe(true)
  pin(100, true)
  expect(controls?.hasAttribute('data-pinned')).toBe(false)
  expect(screen.getByRole('button', { name: 'Set 2' })).toBe(original)
  cleanup()
  expect(disconnect).toHaveBeenCalledOnce()
})
it('keeps set navigation in place and brings a new section into view when deeply scrolled', () => {
  const { update, changeTab, changeScope, animate, scrollBy } = setup()
  fireEvent.click(screen.getByRole('button', { name: 'Set 2' }))
  expect(changeScope).toHaveBeenCalledWith('2')
  update('Overview', '2')
  expect(scrollBy).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Set 2', pressed: true })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Player performance' }))
  expect(changeTab).toHaveBeenCalledWith('Players')
  update('Players', '2')
  expect(scrollBy).toHaveBeenCalledWith({ top: -298, behavior: 'instant' })
  expect(animate).toHaveBeenCalledTimes(2)
})
it('skips panel motion when reduced motion is enabled', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { update, animate } = setup()
  update('Video review')
  expect(animate).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Video review', pressed: true })).toBeTruthy()
})

it('switches report subsections and marks only the selected section active', () => {
  const select = vi.fn()
  const view = (value: string) =>
    createElement(ReportSubtabs, {
      label: 'Player performance sections',
      sections: {
        statistics: 'Performance',
        shots: 'Shot mix',
        direction: 'Shot direction',
        movement: 'Movement & pace',
      },
      value,
      select,
    })
  const { rerender } = render(view('shots'))
  expect(screen.getByRole('button', { pressed: true }).textContent).toBe('Shot mix')
  fireEvent.click(screen.getByRole('button', { name: 'Shot direction' }))
  expect(select).toHaveBeenCalledWith('direction')
  rerender(view('direction'))
  expect(screen.getByRole('button', { pressed: true }).textContent).toBe('Shot direction')
  fireEvent.click(screen.getByRole('button', { name: 'Movement & pace' }))
  expect(select).toHaveBeenLastCalledWith('movement')
})
