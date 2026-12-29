'use client'

import { useEffect, useRef, useState } from 'react'
import { Avatar } from '@/components/scouting/ProfileAvatar'
import type { Row } from './Intelligence'
import css from './compare-picker.module.css'

type Props = {
  suggestions: Row[]
  competition?: string
  season: string
  selected: Row[]
  select: (players: Row[]) => void
  compare: () => void
}
type Results = { term: string; rows: Row[]; count: number; page: number; error?: boolean }

export default function ComparePicker({ suggestions, competition, season, selected, select, compare }: Props) {
  const [query, search] = useState('')
  const [page, setPage] = useState(1)
  const [retry, attempt] = useState(0)
  const [results, update] = useState<Results | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const term = query.trim()
  const current = results?.term === term ? results : null
  const loading = !!term && current?.page !== page
  const matches = term
    ? (current?.rows ??
      suggestions.filter((r) => r.people[0].name.toLowerCase().includes(term.toLowerCase())))
    : suggestions
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    if (!term) return
    const request = new AbortController()
    const timer = setTimeout(
      async () => {
        // Comparison is season-specific, independent of filters on the underlying directory.
        const params = new URLSearchParams({ year: season, q: term, sort: 'rank:asc', page: String(page) })
        new URLSearchParams(competition).forEach((v,k)=>params.set(k,v))
        try {
          const response = await fetch('/api/internal/scouting-intelligence?' + params, {
            signal: request.signal,
          })
          if (!response.ok) throw Error()
          const data = await response.json()
          if (request.signal.aborted) return
          update((previous) => ({
            term,
            page,
            count: data.count,
            rows: page > 1 && previous?.term === term ? [...previous.rows, ...data.rows] : data.rows,
          }))
        } catch {
          if (!request.signal.aborted)
            update((previous) => ({
              term,
              page,
              count: 0,
              rows: page > 1 && previous?.term === term ? previous.rows : [],
              error: true,
            }))
        }
      },
      page === 1 ? 180 : 0,
    )
    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [term, season, competition, page, retry])

  function change(text: string) {
    search(text)
    if (text.trim() !== term) {
      setPage(1)
      update(null)
      if (list.current) list.current.scrollTop = 0
    }
  }
  function toggle(r: Row) {
    if (selected.some((s) => s.id === r.id)) select(selected.filter((s) => s.id !== r.id))
    else if (selected.length < 3) {
      select([...selected, r])
      if (term) {
        input.current?.focus()
        input.current?.select()
      }
    }
  }
  return (
    <div className={css.picker}>
      <div className={css.intro}>
        Choose 2 or 3 players <span>·</span> {season ? season + ' season' : 'All seasons'}
      </div>
      <div className={css.search}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden
        >
          <circle cx="8.5" cy="8.5" r="5.8" />
          <path d="m13 13 4.5 4.5" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={query}
          ref={input}
          placeholder="Search all players…"
          aria-label="Search all players"
          autoComplete="off"
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && query) {
              e.preventDefault()
              change('')
            }
            if (
              e.key === 'Enter' &&
              !loading &&
              term &&
              matches.length === 1 &&
              !selected.some((s) => s.id === matches[0].id)
            )
              toggle(matches[0])
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              list.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
            }
          }}
        />
      </div>
      <div className={css.lineup} aria-label="Selected players" role="group">
        {Array.from({ length: 3 }, (_, i) => {
          const r = selected[i]
          return r ? (
            <button key={r.id} aria-label={'Remove ' + r.people[0].name} onClick={() => toggle(r)}>
              <Avatar p={r.people[0]} />
              <span className={css.name}>{r.people[0].name}</span>
              <span aria-hidden>×</span>
            </button>
          ) : (
            <button
              key={'slot' + i}
              className={css.empty}
              aria-label={'Search for player ' + (i + 1)}
              onClick={() => {
                change('')
                input.current?.focus()
              }}
            >
              <span aria-hidden>+</span>
              {i === 2 ? 'Optional' : 'Player ' + (i + 1)}
            </button>
          )
        })}
      </div>
      <div className={css.resultLabel} role="status">
        {loading
          ? 'Searching…'
          : current?.error
            ? 'Search unavailable'
            : term
              ? current?.count === 1
                ? '1 result'
                : current?.count + ' results'
              : 'On this page'}
        <span>{selected.length} of 3 selected</span>
      </div>
      <div className={css.results} ref={list} aria-busy={loading}>
        {matches.map((r) => {
          const person = r.people[0]
          const chosen = selected.some((s) => s.id === r.id)
          return (
            <button
              key={r.id}
              className={css.result}
              aria-pressed={chosen}
              aria-label={'Compare ' + person.name}
              onClick={() => toggle(r)}
              disabled={!chosen && selected.length >= 3}
            >
              <Avatar p={person} />
              <span className={css.who}>
                <b>{person.name}</b>
                <small>
                  {[
                    person.country?.toUpperCase(),
                    r.totalMatches.toLocaleString('en') + (r.totalMatches === 1 ? ' match' : ' matches'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              {person.ranking != null && person.ranking > 0 && (
                <span className={css.rank}>#{person.ranking}</span>
              )}
              <span className={css.add} aria-hidden>
                {chosen ? '✓' : '+'}
              </span>
            </button>
          )
        })}
        {!matches.length && !loading && !current?.error && (
          <p>{term ? 'No players found. Try a different name.' : 'Search by name to add a player.'}</p>
        )}
        {current?.error ? (
          <button className="ui-btn" onClick={() => attempt((n) => n + 1)}>
            Retry search
          </button>
        ) : (
          current &&
          current.count > matches.length && (
            <button className="ui-btn" disabled={loading} onClick={() => setPage(page + 1)}>
              Show more players
            </button>
          )
        )}
      </div>
      <footer>
        <button
          className="ui-btn"
          data-variant="ghost"
          disabled={!selected.length}
          onClick={() => select([])}
        >
          Clear
        </button>
        <button className="ui-btn" data-variant="primary" disabled={selected.length < 2} onClick={compare}>
          Compare {selected.length > 1 ? selected.length + ' ' : ''}players <span aria-hidden>→</span>
        </button>
      </footer>
    </div>
  )
}
