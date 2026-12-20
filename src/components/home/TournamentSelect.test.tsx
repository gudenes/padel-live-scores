// @vitest-environment jsdom
import React from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import TournamentSelect from './TournamentSelect'

afterEach(cleanup)

function setup(disabled = false) {
  const change = vi.fn()
  render(
    <TournamentSelect label="Season" value={2027} disabled={disabled} onChange={change}
      options={[2027, 2026, 2025].map(value => ({ value, label: String(value) }))} />
  )
  return { field: screen.getByRole('combobox', { name: 'Season' }), change }
}

it('shows the current choice and only commits a changed selection', () => {
  const { field, change } = setup()
  fireEvent.click(field)
  fireEvent.click(screen.getByRole('option', { selected: true, name: '2027' }))
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(field)
  fireEvent.click(screen.getByRole('option', { name: '2026' }))
  expect(change).toHaveBeenCalledWith(2026)
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('allows arrow navigation and consumes Escape before it reaches the sheet', () => {
  const { field, change } = setup()
  fireEvent.keyDown(field, { key: 'Enter' })
  fireEvent.keyDown(field, { key: 'ArrowDown' })
  expect(field.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: '2026' }).id)
  expect(fireEvent.keyDown(field, { key: 'Escape' })).toBe(false)
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(change).not.toHaveBeenCalled()
  expect(fireEvent.keyDown(field, { key: 'Escape' })).toBe(true)
  fireEvent.keyDown(field, { key: 'End' })
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(change).toHaveBeenCalledWith(2025)
})

it('dismisses the list on outside tap or blur without changing the filter', () => {
  const { field, change } = setup()
  fireEvent.click(field)
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('listbox')).toBeNull()
  fireEvent.click(field)
  fireEvent.blur(field)
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(change).not.toHaveBeenCalled()
})

it('keeps the season menu closed while the calendar is loading', () => {
  const { field } = setup(true)
  fireEvent.click(field)
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(screen.queryByRole('listbox')).toBeNull()
})
