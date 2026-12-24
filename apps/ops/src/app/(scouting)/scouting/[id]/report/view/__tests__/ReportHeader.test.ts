// @vitest-environment jsdom
import { createElement as h } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import MatchWorkspace from '../../MatchWorkspace'
import ReportTrail from '../ReportTrail'
import { ReportActions } from '../ReportActions'

vi.mock('next/navigation', () => ({
  usePathname: () => '/scouting/example/report',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../../ScoutLive', () => ({
  default: ({ onExit }: { onExit: () => void }) => h('button', { onClick: onExit }, 'Return to insights'),
}))
afterEach(cleanup)

function show(enabled: boolean, initialLive = false, manual = false) {
  return render(
    h(MatchWorkspace, {
      enabled,
      initialLive,
      matchId: 'example',
      manual,
      localTest: true,
      children: h(
        'div',
        null,
        h(ReportTrail, { tournament: 'Premier Padel Finals', manual, status: 'Scouted' }),
        h('input', { 'aria-label': 'Report selection' }),
      ),
    }),
  )
}
it('keeps Scout live behind the workspace picker and preserves the report on return', () => {
  show(true)
  expect(screen.queryByText('Scout live')).toBeNull()
  expect(screen.getByRole('link', { name: 'Matches' }).getAttribute('href')).toBe('/scouting?view=all')
  expect(screen.getByRole('link', { name: 'Premier Padel Finals' }).getAttribute('href')).toContain(
    'tournamentLabel=Premier+Padel+Finals',
  )
  fireEvent.change(screen.getByLabelText('Report selection'), { target: { value: 'Set 2' } })
  fireEvent.click(screen.getByRole('button', { name: /Match workspace/ }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: /Scout live/ }))
  expect(screen.queryByRole('navigation')).toBeNull()
  fireEvent.click(screen.getByText('Return to insights'))
  expect((screen.getByLabelText('Report selection') as HTMLInputElement).value).toBe('Set 2')
  expect(screen.queryByText('Scout live')).toBeNull()
})
it('keeps the existing live entry point for scouts and protects viewer-only and private reports', () => {
  const first = show(true, true)
  expect(screen.getByRole('button', { name: 'Return to insights' })).toBeTruthy()
  first.unmount()
  show(false, true, true)
  expect(screen.getByRole('heading', { name: 'Match insights' })).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Premier Padel Finals' })).toBeNull()
})
it('opens and dismisses settings separately from exports and preserves refresh', () => {
  const onRefresh = vi.fn()
  render(
    h(ReportActions, {
      settings: h('p', null, 'Scoring'),
      onRefresh,
      loading: false,
      scope: 'all',
      canExport: true,
      hasScout: true,
      hasPbp: true,
      onJson: vi.fn(),
      onScoutCsv: vi.fn(),
      onPbpCsv: vi.fn(),
    }),
  )
  const settings = screen.getByRole('button', { name: 'Report settings' })
  const panel = settings.closest('details')!
  expect(panel.open).toBe(false)
  fireEvent.click(settings)
  expect(panel.open).toBe(true)
  fireEvent.keyDown(settings, { key: 'Escape' })
  expect(panel.open).toBe(false)
  expect(document.activeElement).toBe(settings)
  fireEvent.click(settings)
  fireEvent.pointerDown(document.body)
  expect(panel.open).toBe(false)
  fireEvent.click(settings)
  fireEvent.click(screen.getByText('Refresh server copy'))
  expect(onRefresh).toHaveBeenCalledOnce()
  expect(panel.open).toBe(false)
  expect(screen.getByRole('button', { name: 'Export match data' })).toBeTruthy()
})
