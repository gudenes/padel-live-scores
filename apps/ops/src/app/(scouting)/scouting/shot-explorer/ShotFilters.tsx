'use client'
import { useMemo, useState } from 'react'
import { Icon } from '@/components/IconSprite'
import PlayerDrawer, { useDrawer } from '../players/PlayerDrawer'
import BrandedSelect from '../players/BrandedSelect'
import {
  emptyFilters,
  filterShots,
  labels,
  outcomes,
  type Clip,
  type Entry,
  type ShotCriteria,
} from './catalog'
import s from './shot-filters.module.css'

type Props = {
  filters: ShotCriteria
  clips: Clip[]
  players: Entry['players']
  update: (patch: Partial<ShotCriteria>) => void
}
const keys = ['player', 'shot', 'outcome', 'set', 'side'] as const
const sides = { forehand: 'Forehand', backhand: 'Backhand' }
const ghost = { className: 'ui-btn', 'data-variant': 'ghost', 'data-size': 'sm', type: 'button' } as const
const number = (n: number) => n.toLocaleString('en-US')

export default function ShotFilters({ filters, clips, players, update }: Props) {
  const drawer = useDrawer()
  const [draft, setDraft] = useState<ShotCriteria | null>(null)
  const active = keys.filter((key) => filters[key])
  const options = useMemo(
    () => ({
      player: Object.fromEntries(players.map((p) => [p.id, p.name])),
      shot: Object.fromEntries(
        [...new Set(clips.map((c) => c.shot))]
          .map((id) => [id, labels[id] ?? id] as const)
          .sort((a, b) => a[1].localeCompare(b[1], 'en')),
      ),
      outcome: outcomes,
      set: Object.fromEntries(clips.map((c) => [c.point.set, 'Set ' + c.point.set])),
      side: sides as Record<string, string>,
    }),
    [clips, players],
  )
  const close = () => drawer.finish(() => setDraft(null))
  const total = draft ? filterShots(clips, players, draft).length : 0
  function choices(key: 'player' | 'outcome' | 'side' | 'set', title: string) {
    if (!draft) return null
    const selected = draft[key]
    const short = key === 'set' || key === 'side'
    const items = short ? [['', 'All'], ...Object.entries(options[key])] : Object.entries(options[key])
    return (
      <fieldset className={s.group}>
        <legend>{title}</legend>
        <div className={short ? s.segments : s.tiles}>
          {items.map(([value, name]) => {
            const pressed = value === selected
            return (
              <button
                key={key + '-' + value}
                {...ghost}
                data-variant={pressed ? 'primary' : 'ghost'}
                aria-pressed={pressed}
                onClick={() => setDraft({ ...draft, [key]: pressed ? '' : value })}
              >
                {name}
              </button>
            )
          })}
        </div>
      </fieldset>
    )
  }
  return (
    <>
      <div className={s.toolbar}>
        <label>
          <Icon id="search" />
          <input
            type="search"
            aria-label="Search shots"
            placeholder="Search shots, e.g. Tapia unforced errors"
            value={filters.query}
            onChange={(e) => update({ query: e.target.value })}
          />
        </label>
        <button
          type="button"
          className="ui-btn"
          aria-haspopup="dialog"
          aria-expanded={!!draft}
          onClick={() => setDraft(filters)}
        >
          <svg
            aria-hidden
            width="17"
            height="17"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          >
            <path d="M2 4h16l-6.5 7v5l-3 1v-6z" />
          </svg>
          Filters {!!active.length && <span className={s.badge}>{active.length}</span>}
        </button>
      </div>
      {!!active.length && (
        <div className={s.chips} role="group" aria-label="Applied shot filters">
          {active.map((key) => {
            const name = options[key][filters[key]]
            return (
              <button
                key={key}
                {...ghost}
                aria-label={'Remove ' + name}
                onClick={() => update({ [key]: '' })}
              >
                {name}
                <span aria-hidden>×</span>
              </button>
            )
          })}
          <button {...ghost} onClick={() => update({ ...emptyFilters, query: filters.query })}>
            Clear filters
          </button>
        </div>
      )}
      {draft && (
        <PlayerDrawer
          panel={drawer.ref}
          title="Shot filters"
          subtitle={
            filters.query.trim()
              ? 'Within “' + filters.query.trim().slice(0, 55) + '”'
              : 'Narrow the shots in this match.'
          }
          close={close}
        >
          <form
            className={s.form}
            onSubmit={(e) => {
              e.preventDefault()
              drawer.finish(() => {
                update(draft)
                setDraft(null)
              })
            }}
          >
            <div className={s.scroll}>
              {choices('player', 'Player')}
              <BrandedSelect
                label="Shot type"
                value={draft.shot}
                options={[
                  { value: '', label: 'All shot types' },
                  ...Object.entries(options.shot).map(([value, label]) => ({ value, label })),
                ]}
                onChange={(shot) => setDraft({ ...draft, shot })}
              />
              {choices('outcome', 'Outcome')}
              {choices('set', 'Set')}
              {choices('side', 'Side')}
            </div>
            <footer className={s.actions}>
              <button {...ghost} onClick={() => setDraft({ ...emptyFilters, query: filters.query })}>
                Reset
              </button>
              <button {...ghost} onClick={close}>
                Cancel
              </button>
              <button type="submit" className="ui-btn" data-variant="primary" disabled={!total}>
                <span aria-live="polite">
                  {total ? 'Show ' + number(total) + (total === 1 ? ' shot' : ' shots') : 'No matching shots'}
                </span>
              </button>
            </footer>
          </form>
        </PlayerDrawer>
      )}
    </>
  )
}
