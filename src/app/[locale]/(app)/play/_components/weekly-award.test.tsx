// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import messages from '@/messages/pt.json'
import { AwardPopup, useWeeklyCelebration } from './WeeklyAward'
import type { WeeklyAwardView } from '@/lib/play-weekly-award'

const { resource } = vi.hoisted(() => ({ resource: vi.fn() }))
vi.mock('./usePlayData', () => ({ useApiResource: resource }))
vi.mock('@/components/player/MemberAvatar', () => ({ MemberAvatar: ({ userId }: { userId: string }) => <span data-testid="saved-avatar">{userId}</span> }))
vi.mock('@/components/PlayerAvatar', () => ({ PlayerFigure: () => <span /> }))
const id = '11111111-1111-1111-1111-111111111111'
let counter = 0
const award: WeeklyAwardView = { id: 'test-award', status: 'confirmed', weekStart: '2026-11-23', weekEnd: '2026-11-29', weekOffset: 1, winnerUserId: id,
  winnerName: 'Confirmed member', isWinner: false, firstChampion: true,
  prize: { en: 'Confirmed prize', pt: 'Prémio confirmado' }, winningReason: { en: 'Award rule', pt: 'Regra confirmada' } }

beforeEach(() => {
  award.id = `test-award-${++counter}`
  vi.stubGlobal('React', React)
  const stored = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value), clear: () => stored.clear() })
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  resource.mockReturnValue({ data: { award, viewerKey: 'viewer' }, status: 'ready' })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
function Host() {
  const entry = useWeeklyCelebration('viewer', true)
  return <>{entry.pending && entry.award && <AwardPopup award={entry.award} viewerKey="viewer" onShown={entry.onShown} />}
    {!entry.suppressSettlements && <div>Settlement prompt allowed</div>}</>
}
function show(child: React.ReactNode = <Host />) {
  return render(<NextIntlClientProvider locale="pt" messages={messages} timeZone="Europe/Madrid">{child}</NextIntlClientProvider>)
}
it('announces on product entry with the confirmed identity and no replay controls', () => {
  show()
  expect(screen.getByRole('heading', { name: 'Confirmed member' })).toBeTruthy()
  expect(screen.getByTestId('saved-avatar').textContent).toBe(id)
  expect(screen.getByText('Prémio confirmado')).toBeTruthy()
  expect(screen.queryByText(messages.play.celebration.replay)).toBeNull()
  expect(screen.queryByText(messages.play.celebration.viewCelebration)).toBeNull()
})
it('holds settlement catch-up while checking, but allows it when there is no award', () => {
  resource.mockReturnValue({ data: null, status: 'loading' })
  const view = show()
  expect(screen.queryByText('Settlement prompt allowed')).toBeNull()
  resource.mockReturnValue({ data: { award: null, viewerKey: 'viewer' }, status: 'ready' })
  view.rerender(<NextIntlClientProvider locale="pt" messages={messages}><Host /></NextIntlClientProvider>)
  expect(screen.getByText('Settlement prompt allowed')).toBeTruthy()
})
it('keeps settlements suppressed for this visit after dismissal and never reopens the award on remount', () => {
  const view = show()
  expect(document.body.style.overflow).toBe('hidden')
  fireEvent.click(screen.getByRole('button', { name: messages.play.celebration.close }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.body.style.overflow).not.toBe('hidden')
  expect(screen.queryByText('Settlement prompt allowed')).toBeNull()
  view.rerender(<NextIntlClientProvider locale="pt" messages={messages}><Host /></NextIntlClientProvider>)
  expect(screen.queryByText('Settlement prompt allowed')).toBeNull()
  view.unmount(); show()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Settlement prompt allowed')).toBeTruthy()
})
it('still remembers dismissal within this page session when storage is blocked', () => {
  vi.stubGlobal('localStorage', { getItem: () => { throw Error('blocked') }, setItem: () => { throw Error('blocked') } })
  const view = show()
  fireEvent.click(screen.getByRole('button', { name: messages.play.celebration.dismiss }))
  view.unmount(); show()
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('keeps different viewers independent and personalizes the real winner', () => {
  const view = show()
  fireEvent.click(screen.getByRole('button', { name: messages.play.celebration.dismiss }))
  view.unmount()
  show(<AwardPopup award={{ ...award, isWinner: true }} viewerKey={id} />)
  expect(screen.getByText('Ganhaste!')).toBeTruthy()
})
it('shows artwork and next event and remembers Escape dismissal', () => {
  resource.mockReturnValue({ data: { award: { ...award, artwork: '/play/celebrations/eric-amazon-50-v1.png', nextEvent: { en: 'Next: Premier Finals', pt: 'A seguir: Premier Finals' } }, viewerKey: 'viewer' }, status: 'ready' })
  const view = show()
  expect(screen.getByAltText('Confirmed member · Prémio confirmado')).toBeTruthy()
  expect(screen.getByText('A seguir: Premier Finals')).toBeTruthy()
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
  view.unmount(); show(); expect(screen.queryByRole('dialog')).toBeNull()
})
it('does not close for content clicks, but remembers backdrop dismissal', () => {
  const view = show()
  fireEvent.click(screen.getByRole('heading', { name: 'Confirmed member' }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.click(screen.getByRole('dialog'))
  expect(screen.queryByRole('dialog')).toBeNull()
  view.unmount(); show(); expect(screen.queryByRole('dialog')).toBeNull()
})
it('opens standings only through the results action', () => {
  const navigate = vi.fn()
  const view = show(<AwardPopup award={award} viewerKey="visitor-a" onViewResults={navigate} />)
  fireEvent.click(screen.getByRole('button', { name: messages.play.celebration.dismiss }))
  expect(navigate).not.toHaveBeenCalled()
  view.unmount()
  show(<AwardPopup award={award} viewerKey="visitor-b" onViewResults={navigate} />)
  fireEvent.click(screen.getByRole('button', { name: messages.play.celebration.close }))
  expect(navigate).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('announces a new weekly champion to viewers who dismissed the first award', () => {
  const view = show()
  fireEvent.click(screen.getByRole('button', { name: messages.play.celebration.dismiss }))
  view.unmount()
  const next = { ...award, id: 'next-week', firstChampion: false, winnerName: 'New champion' }
  show(<AwardPopup award={next} viewerKey="viewer" />)
  expect(screen.getByRole('dialog', { name: `${messages.play.celebration.weekly}: New champion` })).toBeTruthy()
  expect(screen.queryByText(messages.play.celebration.champion)).toBeNull()
})
