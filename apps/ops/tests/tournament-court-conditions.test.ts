// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TournamentExplorerTab from '../src/app/(app)/tournament-explorer/_components/TournamentExplorerTab'

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock('../src/app/(app)/tournament-explorer/_components/PadelgodEntryListTab', () => ({ default: () => null }))
vi.mock('../src/app/(app)/tournament-explorer/_components/TournamentMatchesSubtab', () => ({ default: () => null }))
vi.mock('../src/app/(app)/tournament-explorer/_components/TournamentDrawSubtab', () => ({ default: () => null }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows five categories, filters locally, resets and keeps the original mixed description', async () => {
  const tournaments = ['indoor', 'OUTDOOR', 'covered', '3 indoor, 1 outdoor', null].map((venue_type, index) => ({
    id: String(index), name: 'Event ' + index, venue_type, level: 'fip_gold', matchCount: 2,
    phases: [], starts_at: new Date().toISOString(), ends_at: new Date().toISOString(),
  }))
  const fetcher = vi.fn(async () => Response.json({ tournaments }))
  vi.stubGlobal('fetch', fetcher)
  render(createElement(TournamentExplorerTab))
  const table = within(await screen.findByRole('table'))
  for (const label of ['Indoor', 'Outdoor', 'Covered', 'Mixed', 'Unknown']) {
    expect(table.getByText(label)).toBeTruthy()
  }
  const filter = screen.getByLabelText('Court conditions')
  fireEvent.change(filter, { target: { value: 'Unknown' } })
  expect(table.getAllByRole('row')).toHaveLength(2)
  expect(table.getByText('Event 4')).toBeTruthy()
  expect(fetcher).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Reset'))
  expect(table.getAllByRole('row')).toHaveLength(6)
  fireEvent.click(table.getByText('Event 3'))
  expect(screen.getByText('3 indoor, 1 outdoor')).toBeTruthy()
})
