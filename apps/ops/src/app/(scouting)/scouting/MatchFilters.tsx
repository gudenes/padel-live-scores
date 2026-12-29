'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '@/components/IconSprite'
import { catalogFilters, LEAGUE_GROUPS, type CatalogFilters } from '@/lib/scouting/match-catalog'
import { ULTRA_VERSIONS } from '@/lib/scouting/scout-version'
import type { EventOption, PlayerOption } from './match-options'
import { findMatchOptions } from './find-match-options'
import MatchPortrait from './MatchPortrait'
import TournamentFlag, { tournamentTitle } from './TournamentFlag'
import { GenderFilter } from './players/PlayerFilters'
import BrandedSelect from './players/BrandedSelect'
import shared from './shot-explorer/shot-filters.module.css'
import css from './matches.module.css'

export const labels = {
  category: [
    ['men', 'Men'],
    ['women', 'Women'],
  ],
  round: [
    ['final', 'Final'],
    ['semifinal', 'Semifinal'],
    ['quarterfinal', 'Quarterfinal'],
    ['round_of_16', 'Round of 16'],
    ['round_of_32', 'Round of 32'],
    ['round_of_64', 'Round of 64'],
  ],
  scoutSource: [
    ['manual', 'Manual scouting'],
    ['ultra', 'LabVision Ultra'],
  ],
  ultra: ULTRA_VERSIONS.map((v) => [v, 'Ultra ' + v]),
  scouting: [
    ['scouted', 'With scouting'],
    ['unscouted', 'Without scouting'],
    ['pending', 'In progress'],
  ],
  status: [
    ['finished', 'Finished'],
    ['live', 'Live'],
    ['scheduled', 'Scheduled'],
    ['walkover', 'Walkover'],
    ['retired', 'Retired'],
  ],
  kind: [
    ['match', 'Tournament match'],
    ['private', 'Private match'],
  ],
  outcome: [
    ['won', 'Won'],
    ['lost', 'Lost'],
  ],
  league: LEAGUE_GROUPS.flatMap((g) =>
    g.options.map(([value, name]) => [value, name === 'Finals' ? g.label + ' · Finals' : name]),
  ),
}
export function clearFilters(f: CatalogFilters) {
  return catalogFilters({ watchlist: f.watchlist, watched: f.watched, mine: f.mine })
}
function Section({
  icon,
  title,
  children,
  active,
  expanded = false,
}: {
  icon: string
  title: string
  children: ReactNode
  active?: boolean
  expanded?: boolean
}) {
  return (
    <details className={css.section} open={expanded}>
      <summary>
        <Icon id={icon} />
        {title}
        {active && <i />}
        <span aria-hidden="true">⌄</span>
      </summary>
      <div>{children}</div>
    </details>
  )
}
type Item = PlayerOption | EventOption
function Lookup({
  kind,
  items,
  selected,
  toggle,
}: {
  kind: 'player' | 'tournament'
  items: Item[]
  selected: string[]
  toggle: (item: Item) => void
}) {
  const [term, setTerm] = useState('')
  const [result, setResult] = useState<{ term: string; items: Item[]; error?: boolean }>()
  const query = term.trim()
  useEffect(() => {
    if (query.length < 2) return
    let valid = true
    const timer = setTimeout(() => {
      findMatchOptions(kind, query)
        .then((items) => {
          if (valid) setResult({ term: query, items })
        })
        .catch(() => {
          if (valid) setResult({ term: query, items: [], error: true })
        })
    }, 300)
    return () => {
      clearTimeout(timer)
      valid = false
    }
  }, [kind, query])
  const matches =
    query.length < 2
      ? items.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
      : result?.term === query
        ? result.items
        : null
  return (
    <>
      <input
        type="search"
        className="ui-input"
        aria-label={'Find a ' + kind}
        placeholder={'Find a ' + kind}
        value={term}
        maxLength={80}
        onChange={(e) => setTerm(e.target.value)}
      />
      <div className={css.choices}>
        {!matches ? (
          <p role="status">Searching…</p>
        ) : !matches.length ? (
          <p role="status">
            {result?.error && query === result.term
              ? 'Search unavailable. Try again.'
              : 'No results. Try another name.'}
          </p>
        ) : (
          matches.map((p) => (
            <label key={p.id}>
              <input
                type="checkbox"
                checked={selected.includes(p.id)}
                disabled={selected.length >= 10 && !selected.includes(p.id)}
                onChange={() => toggle(p)}
              />
              {'avatar_url' in p && (
                <MatchPortrait name={p.name} photo={p.avatar_url} country={p.country} category={p.category} />
              )}
              {'year' in p && <TournamentFlag country={p.country} />}
              <span>{'year' in p ? tournamentTitle(p.name) : p.name}</span>
              {'year' in p && <small>{p.year}</small>}
            </label>
          ))
        )}
      </div>
    </>
  )
}

type ChoiceKey = 'kind' | 'status' | 'outcome' | 'scouting' | 'scoutSource' | 'ultra'

export default function MatchFilters({
  filters,
  events,
  players,
  apply,
  close,
}: {
  filters: CatalogFilters
  events: EventOption[]
  players: PlayerOption[]
  apply: (f: CatalogFilters) => void
  close: () => void
}) {
  const [draft, setDraft] = useState(filters)
  const update = (patch: Partial<CatalogFilters>) => setDraft((old) => ({ ...old, ...patch, page: 1 }))
  const ids = [draft.tournament, ...draft.events.split(',')].filter(Boolean)
  function selectEvent(item: Item) {
    const next = ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id]
    update({ tournament: '', tournamentLabel: '', tournamentQuery: '', events: next.join(',') })
  }
  const scoutingPanel = useRef<HTMLDivElement>(null)
  const showSource = draft.scouting === 'scouted'
  const showVersions = showSource && draft.scoutSource === 'ultra'
  const revealSelection = useRef(false)
  useEffect(() => {
    if (revealSelection.current) {
      scoutingPanel.current?.scrollIntoView?.({
        block: 'nearest',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }
    revealSelection.current = false
  }, [showSource, showVersions])

  function choose(key: ChoiceKey, value: string) {
    revealSelection.current = (key === 'scouting' && value === 'scouted' && !showSource)
      || (key === 'scoutSource' && value === 'ultra' && !showVersions)
    if ((key === 'scouting' && value !== 'scouted') ||
        (key === 'kind' && value === 'private' && draft.scoutSource === 'ultra')) {
      update({ [key]: value, scoutSource: '', ultra: '' })
    } else if (key === 'scoutSource' && value !== 'ultra') {
      update({ scoutSource: value, ultra: '' })
    } else {
      update({ [key]: value })
    }
  }
  function choices(key: ChoiceKey, title: string) {
    return (
      <fieldset className={shared.group}>
        <legend>{title}</legend>
        <div className={key === 'ultra' || labels[key].length <= 2 ? shared.segments : shared.tiles}>
          {[['', 'All'], ...labels[key]].map(([value, label]) => (
            <button
              type="button"
              className="ui-btn"
              key={value}
              aria-pressed={draft[key] === value}
              disabled={key === 'scoutSource' && value === 'ultra' && draft.kind === 'private'}
              aria-expanded={key === 'scouting' && value === 'scouted' ? showSource
                : key === 'scoutSource' && value === 'ultra' ? showVersions : undefined}
              aria-label={key === 'ultra' && value ? label : undefined}
              data-variant={draft[key] === value ? 'primary' : 'ghost'}
              onClick={() => choose(key, value)}
            >
              {key === 'ultra' && value ? value : label}
            </button>
          ))}
        </div>
      </fieldset>
    )
  }
  function select(key: 'round' | 'league', label: string) {
    return (
      <BrandedSelect
        label={label}
        value={draft[key]}
        options={[
          { value: '', label: 'All ' + (key === 'round' ? 'rounds' : 'circuits') },
          ...labels[key].map(([value, label]) => ({ value, label })),
        ]}
        onChange={(value) => update({ [key]: value })}
      />
    )
  }
  const invalid = !!draft.from && !!draft.to && draft.from > draft.to
  return (
    <form
      className={css.filtersForm}
      onSubmit={(e) => {
        e.preventDefault()
        if (!invalid) apply({ ...draft, page: 1 })
      }}
    >
      <div className={shared.scroll}>
        <fieldset className={shared.group}>
          <legend>Gender</legend>
          <GenderFilter value={draft.category} onChange={(category) => update({ category })} />
        </fieldset>
        <Section
          icon="flag"
          title="Tournament"
          active={!!(ids.length || draft.tournamentLabel || draft.tournamentQuery)}
          expanded
        >
          <Lookup kind="tournament" items={events} selected={ids} toggle={selectEvent} />
          {ids.length >= 10 && <small>Up to 10 tournaments</small>}
        </Section>
        <Section icon="users" title="Player" active={!!draft.player}>
          <Lookup
            kind="player"
            items={players}
            selected={[draft.player]}
            toggle={(p) =>
              update({
                player: draft.player === p.id ? '' : p.id,
                playerName: draft.player === p.id ? '' : p.name,
                outcome: '',
              })
            }
          />
        </Section>
        {draft.player && choices('outcome', 'Player result')}
        {select('round', 'Round')}
        {select('league', 'Circuit')}
        <div className={css.scoutingPanel} ref={scoutingPanel}>
          {choices('scouting', 'Scouting status')}
          {showSource && choices('scoutSource', 'Scouting source')}
          {showVersions && choices('ultra', 'Ultra version')}
        </div>
        <Section title="Date range" icon="today" active={!!(draft.date || draft.from || draft.to)}>
          <div className={css.dates}>
            {(['from', 'to'] as const).map((k) => (
              <label key={k}>
                {k === 'from' ? 'From' : 'To'}
                <input
                  className="ui-input"
                  type="date"
                  value={draft[k] || draft.date}
                  onChange={(e) =>
                    update({
                      from: draft.from || draft.date,
                      to: draft.to || draft.date,
                      date: '',
                      [k]: e.target.value,
                    })
                  }
                />
              </label>
            ))}
          </div>
          {invalid && <p role="alert">End date must be on or after start date.</p>}
        </Section>
        {choices('status', 'Match status')}
        {choices('kind', 'Match type')}
        <Section title="Scouter" icon="doc" active={!!draft.scouter}>
          <input
            className="ui-input"
            aria-label="Scouter email"
            placeholder="Scouter email"
            value={draft.scouter}
            onChange={(e) => update({ scouter: e.target.value })}
          />
        </Section>
      </div>
      <footer className={shared.actions}>
        <button
          type="button"
          className="ui-btn"
          data-variant="ghost"
          onClick={() => setDraft({ ...clearFilters(draft), q: draft.q })}
        >
          Reset
        </button>
        <button type="button" className="ui-btn" data-variant="ghost" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="ui-btn" data-variant="primary" disabled={invalid}>
          Apply filters
        </button>
      </footer>
    </form>
  )
}
