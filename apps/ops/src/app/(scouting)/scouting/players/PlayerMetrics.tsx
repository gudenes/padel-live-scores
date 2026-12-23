'use client'

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import ContextHint from '@/components/ContextHint'
import { Avatar } from '@/components/scouting/ProfileAvatar'
import { birthRegions, birthStatuses } from '@/lib/scouting/intelligence/birthplace-fields'
import { type SortKey, type parseDirectorySort } from '@/lib/scouting/intelligence/directory-sort'
import {
  groups,
  hasRateBar,
  rateComparison,
  metricKeys,
  metrics,
  metricValue,
  presets,
  type MetricKey,
} from '@/lib/scouting/intelligence/player-metrics'
import MetricHeaders from './MetricHeaders'
import ComparePicker from './ComparePicker'
import { useMetricMotion } from './useMetricMotion'
import PlayerPeek from './PlayerPeek'
import PlayerDrawer, { useDrawer } from './PlayerDrawer'
import { Grip, useMetricDrag } from './MetricDrag'
import type { Row } from './Intelligence'
import base from './intelligence.module.css'
import css from './player-metrics.module.css'

type Selection = { name: string; keys: MetricKey[] }
type Preferences = { active: Selection; saved: Selection[]; orders?: Record<string, MetricKey[]> }
const overview = { name: 'Overview', keys: presets.Overview }
const defaults: Preferences = { active: overview, saved: [] }
const standard = Object.entries(presets).map(([name, keys]) => ({ name, keys }))

function sameColumns(a: MetricKey[], b: MetricKey[]) {
  return a.length === b.length && a.every((key) => b.includes(key))
}
function presetOrder(set: Selection, orders: Preferences['orders']) {
  const keys = orders?.[set.name]
  return Array.isArray(keys) && sameColumns(set.keys, keys) ? { ...set, keys } : set
}
function reordered(prefs: Preferences, keys: MetricKey[]): Preferences {
  const active = { ...prefs.active, keys }
  if (Object.hasOwn(presets, active.name)) {
    return { ...prefs, active, orders: { ...prefs.orders, [active.name]: keys } }
  }
  return { ...prefs, active, saved: prefs.saved.map((set) => (set.name === active.name ? active : set)) }
}

function read(key: string): Preferences {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    const valid = (set: Selection) =>
      typeof set?.name === 'string' &&
      Array.isArray(set.keys) &&
      set.keys.length > 0 &&
      set.keys.every((k) => metricKeys.includes(k)) &&
      new Set(set.keys).size === set.keys.length
    if (valid(data?.active) && Array.isArray(data.saved) && data.saved.every(valid)) {
      // A preset can change over time. Only restore permutations of its current columns.
      const orders = Object.fromEntries(standard.map((set) => [set.name, presetOrder(set, data.orders).keys]))
      const preset = standard.find((set) => set.name === data.active.name)
      return { active: preset ? presetOrder(preset, orders) : data.active, saved: data.saved, orders }
    }
  } catch {
    /* Storage may be disabled. */
  }
  return defaults
}
function value(k: MetricKey, row: Row) {
  return metricValue(
    k,
    row.people,
    row.summary,
    row.totalMatches,
    row.recentForm.map((m) => m.won),
  )
}
function format(k: MetricKey, row: Row, n: number | null) {
  if (n === null) return '—'
  switch (metrics[k].format) {
    case 'record':
      return row.summary.wins + '–' + row.summary.losses
    case 'rank':
      return '#' + n
    case 'rate':
    case 'form':
      return (100 * n).toFixed(1) + '%'
    case 'minutes':
      return Math.round(n) + ' min'
    case 'decimal':
      return n.toFixed(1)
    case 'per100':
      return (n * 100).toFixed(1)
    default:
      return n.toLocaleString('en')
  }
}

function RateBar({ row, metric, actual }: { row: Row; metric: MetricKey; actual: number }) {
  const peer = row.benchmarks?.[metric]
  const reference = peer && peer.denominator > 0 ? peer.numerator / peer.denominator : null
  const comparison = rateComparison(metric, actual, reference)
  const tone = comparison?.tone ?? 'unavailable'
  const fill = <span style={{ width: Math.min(100, actual * 100) + '%' }} />
  if (!peer || reference === null || !comparison) {
    return (
      <span className={css.track} data-tone={tone} role="img" aria-label="No peer benchmark available">
        {fill}
      </span>
    )
  }
  const group = peer.side ? (peer.side === 'left' ? 'Left-side peers' : 'Right-side peers') : 'Team peers'
  const { delta } = comparison
  const rating = { better: 'Better than peers', worse: 'Worse than peers', close: 'Near peers' }[
    comparison.tone
  ]
  const gap =
    delta === 0
      ? 'Level with peers'
      : Math.abs(delta) +
        ' percentage point' +
        (Math.abs(delta) === 1 ? '' : 's') +
        (delta > 0 ? ' above' : ' below')
  const label = metrics[metric].label + ' · ' + (100 * reference).toFixed(1) + '% peer benchmark'
  return (
    <span className={css.track} data-tone={tone} data-zero={actual === 0 || undefined}>
      {fill}
      <button
        type="button"
        className={css.benchmark}
        aria-label={label + ' for ' + row.people[0].name + ' · ' + rating}
      >
        <ContextHint
          label={label}
          text={
            (delta === 0 ? gap : rating + ' · ' + gap) +
            '. ' +
            group +
            ' · ' +
            peer.numerator.toLocaleString('en') +
            ' / ' +
            peer.denominator.toLocaleString('en') +
            '. Same category and period. Complete official sessions only, excluding this player.'
          }
        />
      </button>
    </span>
  )
}

function Help({ id }: { id: MetricKey }) {
  const { label, help } = metrics[id]
  return (
    <button type="button" className={'ui-btn ' + css.info} data-variant="ghost" aria-label={'About ' + label}>
      i<ContextHint label={label} text={help} />
    </button>
  )
}
function Modal({
  title,
  close: cancel,
  children,
  picking,
  edit,
}: {
  title: string
  close: () => void
  children: ReactNode
  picking: boolean
  edit: () => void
}) {
  const { ref, finish } = useDrawer()
  const close = () => finish(cancel)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [ref])
  return (
    <dialog
      ref={ref}
      className={css.modal}
      aria-label={title}
      data-picking={picking}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className={css.inner}>
        <header className={css.heading}>
          <h2>{title}</h2>
          {!picking && (
            <button className="ui-btn" data-size="sm" onClick={edit}>
              Edit players
            </button>
          )}
          <button className="ui-btn" data-variant="ghost" aria-label="Close" onClick={close}>
            ✕
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

function Editor({
  prefs,
  commit: save,
  close: cancel,
}: {
  prefs: Preferences
  commit: (p: Preferences) => void
  close: () => void
}) {
  const drawer = useDrawer()
  const close = () => drawer.finish(cancel)
  const commit = (prefs: Preferences) => drawer.finish(() => save(prefs))
  const [keys, setKeys] = useState(prefs.active.keys)
  const [query, search] = useState('')
  const [name, rename] = useState('')
  const [deleting, confirm] = useState(false)
  const term = query.trim().toLowerCase()
  const saving = name.trim()
  const duplicate =
    saving &&
    [...standard, ...prefs.saved, { name: 'Custom' }].some(
      (s) => s.name.toLowerCase() === saving.toLowerCase(),
    )
  const custom = prefs.saved.some((s) => s.name === prefs.active.name)
  function toggle(k: MetricKey) {
    setKeys(keys.includes(k) ? keys.filter((id) => id !== k) : [...keys, k])
  }
  const drag = useMetricDrag(keys, setKeys, true)
  function apply() {
    if (!saving && sameColumns(keys, prefs.active.keys)) {
      commit(reordered(prefs, keys))
      return
    }
    const match = [...standard, ...prefs.saved].find((s) => s.keys.join() === keys.join())
    const active = { name: saving || match?.name || 'Custom', keys }
    const updated = { ...prefs, active, saved: saving ? [...prefs.saved, active] : prefs.saved }
    commit(saving ? updated : reordered(updated, keys))
  }
  const results = groups
    .map((g) => ({
      ...g,
      keys: g.keys.filter((k) =>
        (g.name + ' ' + metrics[k].label + ' ' + metrics[k].help).toLowerCase().includes(term),
      ),
    }))
    .filter((g) => g.keys.length > 0)
  return (
    <PlayerDrawer
      panel={drawer.ref}
      title="Customize metrics"
      wide
      subtitle={prefs.active.name + ' · ' + keys.length + ' columns selected'}
      close={close}
    >
      <div className={css.editor}>
        <div className={css.library}>
          <input
            type="search"
            className="ui-input"
            aria-label="Find a metric"
            placeholder={'Search ' + metricKeys.length + ' metrics…'}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className={css.scroll}>
            {!results.length && <p>No matching metrics</p>}
            {results.map((g) => (
              <details
                key={g.name + Boolean(term)}
                open={!!term || g.name === 'Overview' || g.name === prefs.active.name}
              >
                <summary>
                  {g.name}
                  <span>
                    {g.keys.filter((k) => keys.includes(k)).length} / {g.keys.length}
                  </span>
                </summary>
                {g.keys.map((k) => (
                  <div className={css.choice} key={k}>
                    <label>
                      <input type="checkbox" checked={keys.includes(k)} onChange={() => toggle(k)} />
                      {metrics[k].label}
                    </label>
                    <Help id={k} />
                  </div>
                ))}
              </details>
            ))}
          </div>
        </div>
        <div className={css.chosen}>
          <div className={css.line}>
            <b>Visible columns · {keys.length}</b>
            <button
              className="ui-btn"
              data-size="sm"
              data-variant="ghost"
              onClick={() => setKeys(presets.Overview)}
            >
              Reset to Overview
            </button>
          </div>
          <span className={base.sr} role="status">
            {drag.message}
          </span>
          <div className={css.scroll} data-reorder="list">
            <div className={css.locked}>
              Player <span>Always visible</span>
            </div>
            {keys.map((k, i) => (
              <div
                key={k}
                className={css.order}
                data-metric={k}
                onPointerDown={(e) => {
                  if (!(e.target as Element).closest('button')) drag.start(e, k)
                }}
              >
                <Grip />
                <span>{metrics[k].label}</span>
                <button
                  className="ui-btn"
                  data-variant="ghost"
                  disabled={!i}
                  aria-label={'Move ' + metrics[k].label + ' up'}
                  onClick={() => drag.move(i, i - 1)}
                >
                  ↑
                </button>
                <button
                  className="ui-btn"
                  data-variant="ghost"
                  disabled={i === keys.length - 1}
                  aria-label={'Move ' + metrics[k].label + ' down'}
                  onClick={() => drag.move(i, i + 1)}
                >
                  ↓
                </button>
                <button
                  className="ui-btn"
                  data-variant="ghost"
                  aria-label={'Remove ' + metrics[k].label}
                  onClick={() => toggle(k)}
                >
                  ×
                </button>
              </div>
            ))}
            {!keys.length && <p>Choose at least one metric.</p>}
          </div>
          <label className={css.save}>
            Save as a new set (optional)
            <input
              className="ui-input"
              maxLength={32}
              placeholder="Set name"
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <small>
            {duplicate
              ? 'This name is taken. Choose a different name.'
              : 'Saved for your account in this browser only.'}
          </small>
        </div>
      </div>
      <footer className={css.footer}>
        {custom && (
          <button
            className="ui-btn"
            data-variant="ghost"
            onClick={() =>
              deleting
                ? commit({
                    ...prefs,
                    active: presetOrder(overview, prefs.orders),
                    saved: prefs.saved.filter((s) => s.name !== prefs.active.name),
                  })
                : confirm(true)
            }
          >
            {deleting ? 'Confirm deletion' : 'Delete set'}
          </button>
        )}
        <button className="ui-btn" onClick={close}>
          Cancel
        </button>
        <button
          className="ui-btn"
          data-variant="primary"
          disabled={!keys.length || !!duplicate}
          onClick={apply}
        >
          {saving ? 'Save & apply' : 'Apply'}
        </button>
      </footer>
    </PlayerDrawer>
  )
}

function Comparison({
  suggestions,
  active,
  close,
  season,
}: {
  suggestions: Row[]
  active: Selection
  close: () => void
  season: string
}) {
  const [all, setAll] = useState(false)
  const [rows, select] = useState<Row[]>([])
  const [picking, setPicking] = useState(true)
  return (
    <Modal title="Compare players" close={close} picking={picking} edit={() => setPicking(true)}>
      {picking ? (
        <ComparePicker
          suggestions={suggestions}
          season={season}
          selected={rows}
          select={select}
          compare={() => setPicking(false)}
        />
      ) : (
        <>
          <div className={css.mode}>
            {[active.name, 'All metrics · ' + metricKeys.length].map((label, i) => (
              <button
                key={i}
                className="ui-btn"
                aria-pressed={all === !!i}
                data-variant={all === !!i ? 'primary' : 'ghost'}
                onClick={() => setAll(!!i)}
              >
                {label}
              </button>
            ))}
            <small>✓ Best value among available results</small>
          </div>
          <div className={css.scroll}>
            <table className={css.compare}>
              <thead>
                <tr>
                  <th>Metric</th>
                  {rows.map((r) => (
                    <th key={r.id}>
                      <div className={css.compared}>
                        <Avatar p={r.people[0]} />
                        {r.people[0].name}
                      </div>
                      {small(r) && <small>Small sample</small>}
                    </th>
                  ))}
                </tr>
              </thead>
              {(all ? groups : [active]).map((g) => (
                <tbody key={g.name}>
                  {all && (
                    <tr>
                      <th scope="rowgroup" colSpan={rows.length + 1} className={css.section}>
                        {g.name}
                      </th>
                    </tr>
                  )}
                  {g.keys.map((k) => {
                    const values = rows.map((r) => value(k, r))
                    const valid = values.filter((v): v is number => v !== null)
                    const { goal, label } = metrics[k]
                    const best =
                      goal === 'neutral' || new Set(valid).size < 2
                        ? null
                        : goal === 'higher'
                          ? Math.max(...valid)
                          : Math.min(...valid)
                    return (
                      <tr key={k}>
                        <th scope="row">
                          {label} <Help id={k} />
                        </th>
                        {rows.map((r, i) => {
                          const win = best !== null && values[i] === best
                          return (
                            <td key={r.id} data-best={win}>
                              {win && '✓ '}
                              {format(k, r, values[i])}
                              {k === 'smash' && values[i] !== null && (
                                <small>
                                  {r.summary.smashWinners} / {r.summary.smashes}
                                </small>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              ))}
            </table>
          </div>
        </>
      )}
    </Modal>
  )
}

const small = (r: Row) => r.summary.matches > 0 && r.summary.matches < 5
type Props = {
  userId: string
  rows: Row[]
  directoryHref?: string
  season?: string
  updating?: boolean
  sort: ReturnType<typeof parseDirectorySort>
  onSort: (sort: string) => void
  profileHref: (id: string) => string
  renderForm: (r: Row) => ReactNode
}
export default function PlayerMetrics({
  userId,
  rows,
  directoryHref = '/scouting/players',
  season = '',
  updating = false,
  sort,
  onSort,
  profileHref,
  renderForm,
}: Props) {
  const storage = 'padel.player-metrics.v1:' + userId
  const [prefs, setPrefs] = useState(() => read(storage))
  const [issue, warn] = useState(false)
  const [dialog, open] = useState<'compare' | 'edit' | null>(null)

  const [peek, setPeek] = useState<string | null>(null)
  const peekIndex = peek === null ? -1 : rows.findIndex((row) => row.id === peek)
  const { active, saved } = prefs
  function commit(p: Preferences) {
    setPrefs(p)
    open(null)
    try {
      localStorage.setItem(storage, JSON.stringify(p))
      warn(false)
    } catch {
      warn(true)
    }
  }
  const [draft, setDraft] = useState<MetricKey[] | null>(null)
  const keys = draft ?? active.keys
  const drag = useMetricDrag(keys, setDraft)
  const arranging = draft !== null
  useEffect(() => {
    if (!arranging) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setDraft(null)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [arranging])
  const { tabs, table } = useMetricMotion(active.name, arranging, rows, sort.key + ':' + sort.direction)
  function arrangeHeader(k: SortKey) {
    const label = k === 'name' ? 'Player' : metrics[k].label
    if (k === 'name')
      return (
        <th key={k} scope="col">
          <div>
            Player <span className={css.pin}>Pinned</span>
          </div>
        </th>
      )
    const index = keys.indexOf(k)
    return (
      <th
        key={k}
        scope="col"
        tabIndex={0}
        data-metric={k}
        aria-label={label + ', position ' + (index + 1) + ' of ' + keys.length}
        aria-keyshortcuts="ArrowLeft ArrowRight"
        onPointerDown={(e) => drag.start(e, k)}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
          e.preventDefault()
          const target = e.currentTarget
          drag.move(index, index + (e.key === 'ArrowRight' ? 1 : -1))
          requestAnimationFrame(() => target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }))
        }}
      >
        <div>
          <Grip />
          {label}
        </div>
      </th>
    )
  }
  return (
    <section className={css.workspace} aria-label="Player metrics">
      {arranging ? (
        <div className={css.arrangeBar}>
          <div>
            <b>Arrange · {active.name}</b>
            <span>Drag a column header or use ← →</span>
          </div>
          <span className={base.sr} role="status">
            {drag.message}
          </span>
          <button
            className="ui-btn"
            data-variant="ghost"
            onClick={() => setDraft(Object.hasOwn(presets, active.name) ? presets[active.name] : active.keys)}
          >
            Reset order
          </button>
          <button className="ui-btn" onClick={() => setDraft(null)}>
            Cancel
          </button>
          <button
            className="ui-btn"
            data-variant="primary"
            onClick={() => {
              commit(reordered(prefs, keys))
              setDraft(null)
            }}
          >
            Done
          </button>
        </div>
      ) : (
        <>
          <div className={css.tools}>
            <div className={css.tabs} ref={tabs}>
              <span aria-hidden data-indicator="" className={css.indicator} />
              {[...standard, ...saved, ...(active.name === 'Custom' ? [active] : [])].map((set) => (
                <button
                  key={set.name}
                  className="ui-btn"
                  data-variant="ghost"
                  aria-pressed={active.name === set.name}
                  onClick={() =>
                    commit({
                      ...prefs,
                      active: standard.includes(set) ? presetOrder(set, prefs.orders) : set,
                    })
                  }
                >
                  {set.name}
                </button>
              ))}
            </div>
            <button
              className={'ui-btn ' + css.compareToggle}
              aria-haspopup="dialog"
              onClick={() => open('compare')}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden
              >
                <rect x="2" y="4" width="6" height="12" rx="1.5" />
                <rect x="12" y="4" width="6" height="12" rx="1.5" />
              </svg>
              Compare
            </button>
            <button
              className="ui-btn"
              onClick={() => setDraft(active.keys)}
              disabled={!rows.length || active.keys.length < 2}
              aria-label="Arrange columns"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden
              >
                <rect x="2" y="3" width="16" height="14" rx="2" />
                <path d="M7.5 3v14m5-14v14" />
              </svg>
              Arrange
            </button>
            <button
              className="ui-btn"
              data-variant="primary"
              onClick={() => open('edit')}
              aria-haspopup="dialog"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden
              >
                <path d="M2 6h4m4 0h8M2 14h9m4 0h3" />
                <circle cx="8" cy="6" r="2" />
                <circle cx="13" cy="14" r="2" />
              </svg>
              Metrics <span className={css.count}>{active.keys.length}</span>
            </button>
          </div>
          {issue && (
            <small role="status">Browser storage unavailable. Changes last until you leave this page.</small>
          )}
          <div className={css.selection}>
            {sort.key !== 'name' && sort.key !== 'scouted' && !active.keys.includes(sort.key) && (
              <b>
                Sorted by {metrics[sort.key].label} {sort.direction === 'asc' ? '↑' : '↓'}
              </b>
            )}
          </div>
        </>
      )}
      {!!rows.length && (
        <div className={css.frame} data-updating={updating} data-reorder={arranging ? 'table' : undefined}>
          <table ref={table} className={css.table}>
            <thead>
              <tr>
                {arranging ? (
                  <>
                    {arrangeHeader('name')}
                    {keys.map(arrangeHeader)}
                  </>
                ) : (
                  <MetricHeaders
                    key={active.name}
                    keys={keys}
                    rows={updating ? [] : rows}
                    sort={sort}
                    onSort={onSort}
                    example={(k, r) => {
                      const n = value(k, r)
                      return n === null ? null : format(k, r, n)
                    }}
                  />
                )}
              </tr>
            </thead>
            <tbody inert={updating} aria-busy={updating}>
              {rows.map((r) => {
                const p = r.people[0]
                return (
                  <tr
                    key={r.id}
                    onClick={(e) => {
                      if (arranging) return
                      if (!(e.target as HTMLElement).closest('a,button,input,label')) {
                        e.currentTarget.querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true })
                        setPeek(r.id)
                      }
                    }}
                  >
                    <th scope="row">
                      <div className={css.identity}>
                        <Link
                          className={base.person}
                          href={profileHref(r.id)}
                          aria-haspopup="dialog"
                          aria-label={'Preview ' + p.name}
                          onClick={(event) => {
                            if (
                              event.metaKey ||
                              event.ctrlKey ||
                              event.shiftKey ||
                              event.altKey ||
                              event.button !== 0
                            )
                              return
                            event.preventDefault()
                            if (!arranging) setPeek(r.id)
                          }}
                          prefetch={false}
                          title={
                            p.birth_region
                              ? [
                                  birthRegions[p.birth_region] ?? p.birth_region,
                                  birthStatuses[p.birth_status ?? ''] ?? 'Unresolved',
                                  p.birth_reason,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')
                              : undefined
                          }
                        >
                          <Avatar p={p} />
                          <b>{p.name}</b>
                          <span aria-hidden className={css.peekArrow}>
                            ›
                          </span>
                        </Link>
                        {small(r) && (
                          <span
                            className={css.sample}
                            role="img"
                            aria-label="Small sample"
                            title="Small sample · fewer than five matches with point data"
                          >
                            •
                          </span>
                        )}
                      </div>
                    </th>
                    {keys.map((k) => {
                      const n = value(k, r)
                      return (
                        <td key={k} data-sorted={(!arranging && sort.key === k) || undefined}>
                          {k === 'form' ? renderForm(r) : format(k, r, n)}
                          {k === 'scouted' && r.summary.inProgress > 0 && (
                            <small>{r.summary.inProgress} in progress</small>
                          )}
                          {k === 'smash' && n !== null && (
                            <small>
                              {r.summary.smashWinners} / {r.summary.smashes}
                            </small>
                          )}
                          {n !== null && hasRateBar(k) && <RateBar row={r} metric={k} actual={n} />}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {peekIndex >= 0 && (
        <PlayerPeek
          rows={rows}
          index={peekIndex}
          directoryHref={directoryHref}
          season={season}
          profileHref={profileHref}
          metricText={(k, r) => format(k, r, value(k, r))}
          close={() => setPeek(null)}
        />
      )}
      {dialog === 'edit' && <Editor prefs={prefs} commit={commit} close={() => open(null)} />}
      {dialog === 'compare' && (
        <Comparison
          suggestions={updating ? [] : rows}
          season={season}
          active={active}
          close={() => open(null)}
        />
      )}
    </section>
  )
}
