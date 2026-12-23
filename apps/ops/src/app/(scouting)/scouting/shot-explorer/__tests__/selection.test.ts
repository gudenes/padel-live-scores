// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import MatchSelector from '../MatchSelector'
import { filterShots, emptyFilters, type Entry, type Clip } from '../catalog'

const entry = (id: string, tournamentId: string): Entry => ({
  id,
  tournamentId,
  tournament: 'Finals ' + tournamentId,
  revision: 1,
  video: id,
  label: 'Teams ' + id,
  detail: 'Final · 10 Dec',
  players: [{ id: 'p', name: 'Agustín Tapia' }],
})
const entries = [entry('A', '2026'), entry('B', '2026'), entry('C', '2025')]
function setup() {
  const choose = vi.fn()
  render(createElement(MatchSelector, { entries, current: entries[1], choose, pending: false }))
  return choose
}
afterEach(cleanup)
it('groups matches by event and keeps a deep-linked match selected', () => {
  const choose = setup()
  fireEvent.click(screen.getByRole('button', { name: /^Match Teams B/ }))
  const list = within(screen.getByRole('listbox', { name: 'Match' }))
  expect(list.getAllByRole('option')).toHaveLength(2)
  expect(list.getByRole('option', { selected: true }).textContent).toContain('Teams B')
  fireEvent.click(list.getByRole('option', { name: /Teams A/ }))
  expect(choose).toHaveBeenCalledWith('A')
})
it('searches by season and selects the first match in the tournament', () => {
  const choose = setup()
  fireEvent.click(screen.getByRole('button', { name: /^Tournament Finals/ }))
  const input = screen.getByRole('combobox', { name: 'Search tournaments' })
  fireEvent.change(input, { target: { value: '2025' } })
  expect(screen.getAllByRole('option')).toHaveLength(1)
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(choose).toHaveBeenCalledWith('C')
})
it('supports accent-insensitive search, arrows, Escape and empty results', () => {
  const choose = setup()
  const button = screen.getByRole('button', { name: /^Match Teams B/ })
  fireEvent.click(button)
  const input = screen.getByRole('combobox', { name: 'Search matches' })
  fireEvent.change(input, { target: { value: 'missing' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByText('No matches found.')).toBeTruthy()
  fireEvent.change(input, { target: { value: 'agustin 10 dec' } })
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  expect(input.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: /Teams B/ }).id)
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(document.activeElement).toBe(button)
  expect(choose).not.toHaveBeenCalled()
})
it('combines all five drawer criteria with the existing search', () => {
  const shot = {
    slot: 0,
    shot: 'volley',
    side: 'backhand',
    outcome: 'unforced',
    point: { set: 1 },
    terms: ['p59'],
  } as Clip
  const clips = [shot, { ...shot, side: 'forehand' }, { ...shot, outcome: 'live' }, { ...shot, shot: 'lob' }]
  const filter = {
    query: 'p59',
    shot: 'volley',
    side: 'backhand',
    outcome: 'unforced',
    player: 'p',
    set: '1',
  }
  expect(filterShots(clips, entries[0].players, filter)).toEqual([shot])
  expect(filterShots(clips, entries[0].players, { ...filter, set: '2' })).toHaveLength(0)
  expect(filterShots(clips, entries[0].players, { ...emptyFilters, query: 'p59' })).toHaveLength(4)
})
