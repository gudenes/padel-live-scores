export interface TournamentFilters {
  /** Calendar year of the tournament's `starts_at`. Defaults to current
   *  year so the page opens on "this season" out of the box. */
  year: number
  /** Free-text substring match on tournament name. Case-insensitive,
   *  trims to-empty before applying. Lets the user jump to a specific
   *  event without scrolling — e.g., "brussels" surfaces just Brussels. */
  eventName: string
  countries: Set<string>
  when: 'all' | 'this_month' | 'next_30' | 'next_90'
  estado: {
    live: boolean
    upcoming: boolean
    completed: boolean
  }
}

const CURRENT_YEAR = new Date().getFullYear()

export const DEFAULT_FILTERS: TournamentFilters = {
  year: CURRENT_YEAR,
  eventName: '',
  countries: new Set(),
  when: 'all',
  estado: { live: true, upcoming: true, completed: true },
}

export function activeFilterCount(f: TournamentFilters): number {
  let n = 0
  if (f.eventName.trim().length > 0) n += 1
  n += f.countries.size
  if (f.when !== 'all') n += 1
  if (!f.estado.live || !f.estado.upcoming || !f.estado.completed) n += 1
  return n
}

export function clearTournamentFilters(filters: TournamentFilters): TournamentFilters {
  return { ...DEFAULT_FILTERS, year: filters.year, countries: new Set() }
}

export function seasonCountries(
  rows: { starts_at: string; country: string | null }[],
  year: number,
) {
  const codes = new Set<string>()
  for (const row of rows) {
    if (row.country && new Date(row.starts_at).getFullYear() === year) {
      codes.add(row.country.toUpperCase())
    }
  }
  return codes
}
