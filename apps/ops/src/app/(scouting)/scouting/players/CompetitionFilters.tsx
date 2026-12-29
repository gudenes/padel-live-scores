'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  circuits,
  circuitFor,
  levelsFor,
  tierLabel,
  resetCompetition,
  type Competition,
  type CompetitionOptions,
} from '@/lib/scouting/intelligence/competition'
import PlayerDrawer, { useDrawer } from './PlayerDrawer'
import BrandedSelect from './BrandedSelect'
import css from './competition-filters.module.css'

type Props = {
  original?: Competition & { year: string }
  year?: string
  scope: Competition
  options?: CompetitionOptions
  change: (changes: Required<Competition>) => void
}

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export function competitionLabel(scope: Competition, options?: CompetitionOptions) {
  return [
    circuits[scope.circuit as keyof typeof circuits],
    scope.tiers?.split(',').filter(Boolean).map(tierLabel).join(' + '),
    scope.tournament && (options?.tournaments.find((t) => t.id === scope.tournament)?.name ?? 'Tournament'),
  ]
    .filter(Boolean)
    .join(' · ')
}

export default function CompetitionFilters({ scope, options: initial, change, original, year }: Props) {
  const { circuit = '', tiers = '', tournament = '' } = scope
  const request =
    initial &&
    original &&
    (year !== original.year || circuit !== (original.circuit || '') || tiers !== (original.tiers || ''))
      ? new URLSearchParams({ competitionOnly: '1', year: year ?? '', circuit, tiers }).toString()
      : ''
  const [loaded, setLoaded] = useState<{ request: string; options?: CompetitionOptions }>()
  useEffect(() => {
    if (!request) return
    const controller = new AbortController()
    fetch('/api/internal/scouting-intelligence?' + request, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((options) => {
        if (!controller.signal.aborted) setLoaded({ request, options })
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ request })
      })
    return () => controller.abort()
  }, [request])
  const options = request ? (loaded?.request === request ? loaded.options : undefined) : initial
  const chosen = tiers.split(',').filter(Boolean)
  const levels = levelsFor(
    [...new Set([...(options?.levels ?? initial?.levels ?? []), ...chosen])],
    circuit || 'premier',
  )
  const events = options?.tournaments ?? []
  const current = events.find((t) => t.id === tournament)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const items = useMemo(
    () => events.filter((t) => normalize(t.name).includes(normalize(query.trim()))),
    [events, query],
  )
  function close() {
    setOpen(false)
    setQuery('')
  }
  function select(id: string) {
    close()
    trigger.current?.focus()
    change({ circuit, tiers, tournament: id })
  }
  function toggle(level: string) {
    const next = chosen.includes(level) ? chosen.filter((l) => l !== level) : [...chosen, level]
    change({ circuit: circuit || circuitFor(level), tiers: next.sort().join(','), tournament: '' })
  }
  return (
    <section className={css.bar} aria-label="Competition filters">
      <div className={css.heading}>
        <strong>Competition</strong>
        {(circuit || tiers || tournament) && (
          <button
            className="ui-btn"
            data-variant="ghost"
            type="button"
            onClick={() => change(resetCompetition)}
          >
            Clear
          </button>
        )}
      </div>
      <div className={css.circuit}>
        <BrandedSelect
          label="Circuit"
          value={circuit}
          onChange={(value) => change({ ...resetCompetition, circuit: value })}
          options={[
            { value: '', label: 'All circuits' },
            ...Object.entries(circuits).map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>
      <div className={css.tiers} role="group" aria-label="Tournament tiers">
        <span>{circuit ? 'Tiers' : 'Premier Padel tiers'}</span>
        {circuit && (
          <button
            className="ui-btn"
            data-variant="ghost"
            type="button"
            aria-pressed={!tiers}
            onClick={() => change({ ...resetCompetition, circuit })}
          >
            All
          </button>
        )}
        {levels.map((level) => (
          <button
            key={level}
            type="button"
            className="ui-btn"
            data-variant={chosen.includes(level) ? 'primary' : 'ghost'}
            aria-pressed={chosen.includes(level)}
            onClick={() => toggle(level)}
          >
            {tierLabel(level)}
          </button>
        ))}
      </div>
      <div
        className={css.event}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) close()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.preventDefault()
            e.stopPropagation()
            close()
            trigger.current?.focus()
          }
          if (!open || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
          const nodes = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('input,button[data-option]'))
          e.preventDefault()
          const i = nodes.indexOf(document.activeElement as HTMLElement)
          nodes[(i + (e.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length]?.focus()
        }}
      >
        <span>Tournament</span>
        <button
          ref={trigger}
          className="ui-btn"
          data-variant="ghost"
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={
            'Tournament · ' + (current?.name || (tournament ? 'Selected tournament' : 'All tournaments'))
          }
          onClick={() => (open ? close() : setOpen(true))}
        >
          <span>{current?.name || (tournament ? 'Selected tournament' : 'All tournaments')}</span>
          <span aria-hidden>{open ? '⌃' : '⌄'}</span>
        </button>
        {open && (
          <div role="dialog" aria-label="Choose a tournament" className={css.menu}>
            <input
              autoFocus
              type="search"
              aria-label="Search tournaments"
              placeholder="Search tournaments…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (items.length === 1) select(items[0].id)
                }
              }}
            />
            <div className={css.results}>
              {!query && (
                <button
                  type="button"
                  data-option
                  className="ui-btn"
                  data-variant={!tournament ? 'primary' : 'ghost'}
                  aria-pressed={!tournament}
                  onClick={() => select('')}
                >
                  All tournaments
                </button>
              )}
              {items.map((t) => (
                <button
                  type="button"
                  data-option
                  key={t.id}
                  className="ui-btn"
                  data-variant={t.id === tournament ? 'primary' : 'ghost'}
                  aria-pressed={t.id === tournament}
                  onClick={() => select(t.id)}
                >
                  <span>{t.name}</span>
                  <small>
                    {tierLabel(t.level)} · {t.scouted} of {t.total} matches scouted
                  </small>
                </button>
              ))}
              {!items.length && (
                <p role="status">
                  {options
                    ? 'No tournaments found'
                    : loaded?.request === request
                      ? 'Could not load tournaments'
                      : 'Loading tournaments…'}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

export function ProfileCompetition({ scope, options, change, year }: Props) {
  const drawer = useDrawer()
  const [draft, setDraft] = useState<Required<Competition> | null>(null)
  const close = () => drawer.finish(() => setDraft(null))
  return (
    <>
      <button
        className={'ui-btn ' + css.profile}
        type="button"
        aria-haspopup="dialog"
        data-variant="ghost"
        onClick={() => setDraft({ ...resetCompetition, ...scope })}
      >
        {competitionLabel(scope, options) || 'Filter tournaments'}
      </button>
      {draft && (
        <PlayerDrawer
          panel={drawer.ref}
          title="Competition filters"
          subtitle="Apply to all metrics for this period."
          close={close}
        >
          <div className={css.content}>
            <CompetitionFilters
              scope={draft}
              original={{ ...scope, year: year || '' }}
              year={year}
              options={options}
              change={setDraft}
            />
          </div>
          <footer className={css.footer}>
            <button type="button" className="ui-btn" data-variant="ghost" onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className="ui-btn"
              data-variant="primary"
              onClick={() =>
                drawer.finish(() => {
                  setDraft(null)
                  change(draft)
                })
              }
            >
              Apply filters
            </button>
          </footer>
        </PlayerDrawer>
      )}
    </>
  )
}
