// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MatchesFilterClient from '../MatchesFilterClient'

const { setFilters } = vi.hoisted(() => ({ setFilters: vi.fn() }))

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('@/hooks/useMatchesFilters', () => ({
  useMatchesFilters: () => ({
    filters: { league: 'all', category: 'all', status: { live: true, upcoming: true, finished: true } },
    setFilters, reset: vi.fn(), hydrated: false, activeCount: 0,
  }),
}))
vi.mock('../MatchesFilterBar', () => ({
  default: ({ onToggleLive, liveButtonRef }: { onToggleLive: () => void; liveButtonRef: React.Ref<HTMLButtonElement> }) => (
    <button ref={liveButtonRef} onClick={onToggleLive}>LIVE</button>
  ),
}))
vi.mock('../MatchesFilterSheet', () => ({ default: () => null }))
vi.mock('../EmptyState', () => ({ default: () => null }))

const props = {
  rootId: 'matches-filter-root', hasLiveMatches: false, hasLiveNow: false,
  isOnToday: true, onGoToToday: vi.fn(), selectedIso: '2026-12-22',
}

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks() })
afterEach(() => { cleanup(); vi.useRealTimers() })

function openHint() {
  fireEvent.click(screen.getByRole('button', { name: 'LIVE' }))
  expect(screen.queryByRole('status')).not.toBeNull()
}

describe('LIVE hint dismissal', () => {
  it('keeps the hint mounted through a touch until its click closes it', () => {
    const underlyingAction = vi.fn()
    render(<div onClick={underlyingAction}><MatchesFilterClient {...props} /><button onClick={underlyingAction}>Behind hint</button></div>)
    openHint()
    underlyingAction.mockClear()
    const hint = screen.getByRole('status')
    const text = screen.getByText('liveToast.sub')
    fireEvent.pointerDown(text, { pointerType: 'touch' })
    expect(screen.queryByRole('status')).toBe(hint)
    fireEvent.pointerUp(text, { pointerType: 'touch' })
    expect(screen.queryByRole('status')).toBe(hint)
    fireEvent.click(text)
    expect(screen.queryByRole('status')).toBeNull()
    expect(underlyingAction).not.toHaveBeenCalled()
  })

  it('dismisses when live matches arrive so one tap activates the filter', () => {
    const view = render(<MatchesFilterClient {...props} />)
    openHint()
    view.rerender(<MatchesFilterClient {...props} hasLiveNow />)
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'LIVE' }))
    expect(setFilters).toHaveBeenCalledExactlyOnceWith({
      league: 'all', category: 'all',
      status: { live: true, upcoming: false, finished: false },
    })
  })

  it('closes on an outside tap while preserving the tapped control action', () => {
    const action = vi.fn()
    render(<><MatchesFilterClient {...props} /><button onClick={action}>Other day</button></>)
    openHint()
    const otherDay = screen.getByRole('button', { name: 'Other day' })
    fireEvent.pointerDown(otherDay)
    fireEvent.click(otherDay)
    expect(screen.queryByRole('status')).toBeNull()
    expect(action).toHaveBeenCalledOnce()
  })

  it('closes on a programmatic day change and stays closed when returning', () => {
    const view = render(<MatchesFilterClient {...props} />)
    openHint()
    view.rerender(<MatchesFilterClient {...props} selectedIso="2026-12-23" />)
    expect(screen.queryByRole('status')).toBeNull()
    view.rerender(<MatchesFilterClient {...props} />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('closes when LIVE is tapped again and can reopen afterwards', () => {
    render(<MatchesFilterClient {...props} />)
    openHint()
    const button = screen.getByRole('button', { name: 'LIVE' })
    fireEvent.pointerDown(button)
    fireEvent.click(button)
    expect(screen.queryByRole('status')).toBeNull()
    openHint()
  })

  it('still closes automatically after 4.5 seconds', () => {
    render(<MatchesFilterClient {...props} />)
    openHint()
    act(() => { vi.advanceTimersByTime(4500) })
    expect(screen.queryByRole('status')).toBeNull()
  })
})
