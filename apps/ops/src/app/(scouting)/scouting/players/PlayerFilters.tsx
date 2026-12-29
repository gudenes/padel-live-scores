'use client'
import { useState } from 'react'
import { currentSeason } from '@/lib/scouting/intelligence/season'
import type { SavedSearch } from '@/lib/scouting/intelligence/saved-player-views'
import BrandedSelect from './BrandedSelect'
import css from './player-views.module.css'

type Props = {
  competitionLabel?: string
  search: SavedSearch
  years: string[]
  value: string
  views: { id: string; name: string }[]
  busy: boolean
  choose: (id: string) => void
  navigate: (changes: Record<string, string | null>) => void
  edit: () => void
}

export function GenderFilter({ value, onChange }: { value: string; onChange: (gender: string) => void }) {
  return (
    <div className={css.gender} role="group" aria-label="Gender">
      {[
        ['', 'All'],
        ['men', 'Men'],
        ['women', 'Women'],
      ].map(([id, label]) => (
        <button
          type="button"
          key={id}
          className="ui-btn"
          data-variant="ghost"
          data-gender={id}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
export default function PlayerFilters({ competitionLabel, search, years, value, views, busy, choose, navigate, edit }: Props) {
  const [query, setQuery] = useState(search.q)
  const year = currentSeason()
  const seasons = [...new Set([year, search.year, ...years].filter(Boolean))].sort().reverse()
  const filtered = !!(search.circuit || search.tiers || search.tournament || search.q || search.gender || search.year !== year || value !== 'all')
  const update = (changes: Record<string, string | null>) =>
    navigate({ q: query.trim() || null, page: null, ...changes })
  return (
    <div className={css.filters} role="group" aria-label="Player filters">
      <form
        className={css.find}
        role="search"
        aria-label="Search players"
        onSubmit={(event) => {
          event.preventDefault()
          update({})
        }}
      >
        <button type="submit" className="ui-btn" data-variant="ghost" aria-label="Search players">
          <svg
            aria-hidden
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <circle cx="8.5" cy="8.5" r="5.8" />
            <path d="m13 13 4.5 4.5" />
          </svg>
        </button>
        <input
          aria-label="Find a player"
          placeholder="Search players…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button
            type="button"
            className="ui-btn"
            data-variant="ghost"
            aria-label="Clear player search"
            onClick={() => {
              setQuery('')
              if (search.q) update({ q: null })
            }}
          >
            ×
          </button>
        )}
      </form>
      <GenderFilter value={search.gender} onChange={(gender) => update({ gender: gender || null })} />
      <div className={css.picker}>
        <BrandedSelect
          label="Season"
          value={search.year}
          onChange={(year) => update({ year })}
          options={[
            ...seasons.map((id) => ({ value: id, label: id + ' season' })),
            { value: '', label: 'All seasons' },
          ]}
        />
      </div>
      <div className={css.picker}>
        <BrandedSelect
          label="Player view"
          value={value}
          onChange={(id) => {
            if (!busy) choose(id)
          }}
          options={[
            { value: 'all', label: 'All players' },
            { value: 'scouted', label: 'With point data' },
            { value: 'watch', label: 'My watchlist' },
            ...(value === 'unsaved' ? [{ value: 'unsaved', label: 'Unsaved view' }] : []),
            ...views.map((v) => ({ value: v.id, label: v.name, description: 'Saved view' })),
          ]}
        />
      </div>
      <button
        type="button"
        className={'ui-btn ' + css.extra}
        aria-haspopup="dialog"
        onClick={edit}
        disabled={busy}
        title="Add rules or create a saved view"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 20 20"
          stroke="currentColor"
          strokeWidth="1.6"
          fill="none"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M2 4h16l-6.5 7v5l-3 1v-6z" />
        </svg>
        Filters{competitionLabel && <span className={css.appliedCompetition} title={competitionLabel}>{competitionLabel}</span>}
      </button>
      {filtered && (
        <button
          className={'ui-btn ' + css.reset}
          data-variant="ghost"
          aria-label="Reset filters"
          title="Reset filters"
          onClick={() => {
            setQuery('')
            update({ q: null, gender: null, year: null, ...(search.circuit || search.tiers || search.tournament ? {circuit:null,tiers:null,tournament:null} : {}), filter: null, rules: null, savedView: null })
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            stroke="currentColor"
            strokeWidth="1.7"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M3 3v5h5M3 8a7 7 0 1 1 .8 6" />
          </svg>
        </button>
      )}
    </div>
  )
}
