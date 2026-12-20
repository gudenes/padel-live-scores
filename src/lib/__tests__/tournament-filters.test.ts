import { describe, expect, it } from 'vitest'
import { DEFAULT_FILTERS, activeFilterCount, clearTournamentFilters, seasonCountries } from '../tournament-filters'

describe('tournament calendar filters', () => {
  const year = DEFAULT_FILTERS.year + 1
  const nextSeason = { ...DEFAULT_FILTERS, year }

  it('keeps the season out of the badge when opening next year from Home', () => {
    expect(activeFilterCount(nextSeason)).toBe(0)
    expect(activeFilterCount({ ...nextSeason, eventName: '  ' })).toBe(0)
  })

  it('counts removable selections and clears them without changing season or mutating the draft', () => {
    const draft = {
      ...nextSeason,
      eventName: 'gold',
      countries: new Set(['ES', 'IT']),
      when: 'next_90' as const,
      estado: { live: false, upcoming: true, completed: false },
    }
    const cleared = clearTournamentFilters(draft)
    expect(cleared).toEqual(nextSeason)
    expect(activeFilterCount(cleared)).toBe(0)
    expect(activeFilterCount(draft)).toBe(5)
  })

  it('only offers countries from the selected year and deduplicates codes', () => {
    const rows = [
      { starts_at: '2026-07-01', country: 'GB' },
      { starts_at: '2027-01-04', country: 'uy' },
      { starts_at: '2027-02-01', country: 'UY' },
      { starts_at: '2027-05-01', country: 'ES' },
      { starts_at: '2027-06-01', country: null },
    ]
    expect(seasonCountries(rows, 2027)).toEqual(new Set(['UY', 'ES']))
    expect(seasonCountries(rows, 2026)).toEqual(new Set(['GB']))
    expect(seasonCountries(rows, 2025).size).toBe(0)
  })
})
