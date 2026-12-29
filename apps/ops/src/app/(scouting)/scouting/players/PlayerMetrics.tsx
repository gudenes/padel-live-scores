'use client'

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import ContextHint from '@/components/ContextHint'
import { Avatar } from '@/components/scouting/ProfileAvatar'
import { birthRegions, birthStatuses } from '@/lib/scouting/intelligence/birthplace-fields'
import { isRallySort, sortLabel, type SortKey, type parseDirectorySort } from '@/lib/scouting/intelligence/directory-sort'
import {
  groups,
  columnLabel,
  inScope,
  per100Digits,
  scopes,
  type PlayerSummary,
  type MetricScope,
  hasRateBar,
  rateComparison,
  metricKeys,
  metrics,
  metricValue,
  presets,
  type MetricKey,
} from '@/lib/scouting/intelligence/player-metrics'
import { trackingKeys, guideSets, isGuide, displayGuide, tracking, trackingNote } from '@/lib/scouting/intelligence/guide-metrics'
import { RallyCells, RallyLegend } from './RallyBands'
import { GuideCell } from './GuideCell'
import { parsePlayerRules } from '@/lib/scouting/intelligence/player-views'
import { filterMetric } from '@/lib/scouting/intelligence/metric-filters'
import MetricReview from './MetricReview'
import { primary, type Primary } from '@/lib/scouting/intelligence/metric-review'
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
// The five rally bands show each player's direct winner rate. Keep the
// separate 5–9 shot pair outcome (M16) available for All 44 and custom views.
const guideViews: typeof guideSets = {
  ...guideSets,
  Rallies: guideSets.Rallies.filter(k => k !== 'M16'),
  'Tracking · 19': trackingKeys,
  'All 44': Object.values(guideSets).flat(),
}
const overview = { name: 'Overview', keys: presets.Overview }
const defaults: Preferences = { active: overview, saved: [] }
const standard = Object.entries(presets).map(([name, keys]) => ({ name, keys }))

const guideRoutes: Record<string, string> = {
  Finishing:'guide', 'Per 100 shots':'per-100-shots', Rallies:'rallies',
  'Court position':'court-position', Transitions:'transitions', Movement:'movement',
  Clutch:'clutch', 'Shot outcomes':'shot-outcomes', 'Tracking · 19':'tracking', 'All 44':'all44',
}
function fromRoute(initial: Preferences): Preferences {
  if(typeof window==='undefined') return initial
  const requested = new URLSearchParams(location.search).get('metrics')
  const group = Object.keys(guideRoutes).find(name=>guideRoutes[name]===requested)
  if(group) return {...initial,active:{name:'Guide',keys:guideViews[group]}}
  const preset = standard.find(set=>set.name.toLowerCase()===requested)
  return preset ? {...initial,active:presetOrder(preset,initial.orders)} : initial
}
function syncRoute(active:Selection, filtered=false) {
  if(location.pathname!=='/scouting/players')return
  const url = new URL(location.href)
  const group=Object.keys(guideViews).find(name=>sameColumns(guideViews[name],active.keys))
  const key=filtered ? 'filtered' : active.name==='Guide' && group ? guideRoutes[group] :
    standard.find(set=>set.name===active.name)?.name.toLowerCase()
  if(key) url.searchParams.set('metrics',key)
  else url.searchParams.delete('metrics')
  if(url.href!==location.href) history.replaceState(null,'',url)
}

function sameColumns(a: MetricKey[], b: MetricKey[]) {
  return a.length === b.length && a.every((key) => b.includes(key))
}
function presetOrder(set: Selection, orders: Preferences['orders']) {
  const keys = orders?.[set.name]
  return Array.isArray(keys) && sameColumns(set.keys, keys) ? { ...set, keys } : set
}
function reordered(prefs: Preferences, keys: MetricKey[]): Preferences {
  const active = { ...prefs.active, keys }
  if (active.name === 'Guide') return { ...prefs, active }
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
      const preset =
        data.active.name === 'Guide' ? undefined : standard.find((set) => set.name === data.active.name)
      const active: Selection = preset ? presetOrder(preset, orders) : data.active
      if (active.name === 'Guide' && sameColumns(active.keys, guideSets.Rallies)) {
        active.keys = active.keys.filter(k => k !== 'M16')
      }
      return { active, saved: data.saved, orders }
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
  if (isGuide(k)) return displayGuide(k, n, (row.summary as PlayerSummary).guide)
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
      return (n * 100).toFixed(per100Digits(k))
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
      i
      <ContextHint
        label={label}
        text={
          isGuide(id) ? id + ' · ' + help + (tracking(id) ? ' ' + trackingNote : '') : help
        }
      />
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
  const [scope, setScope] = useState<MetricScope>('Current')
  const visible = groups.filter((g) => inScope(g, scope))
  const results = visible
    .map((g) => ({
      ...g,
      keys: g.keys.filter((k) =>
        (g.name + ' ' + k + ' ' + columnLabel(k) + ' ' + metrics[k].help).toLowerCase().includes(term),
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
            placeholder={'Search ' + visible.flatMap((g) => g.keys).length + ' metrics…'}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className={css.scope} role="group" aria-label="Metric scope">
            {scopes.map((option) => (
              <button
                key={option}
                type="button"
                className="ui-btn"
                data-size="sm"
                data-variant={scope === option ? 'primary' : 'ghost'}
                aria-pressed={scope === option}
                onClick={() => setScope(option)}
              >
                {option}
              </button>
            ))}
          </div>
          {scope === 'Reference' && (
            <small className={css.hint}>
              Earlier formulas and unavailable tracking. Saved views keep their original definitions.
            </small>
          )}
          <div key={scope} className={css.scroll}>
            {!results.length && <p>No matching metrics</p>}
            {results.map((g) => (
              <details
                key={g.name + Boolean(term)}
                open={!!term || scope === 'Reference' || g.keys.some((k) => prefs.active.keys.includes(k))}
              >
                <summary>
                  {g.name} {scope === 'Current' && <small className={css.hint}>{g.scope}</small>}
                  <span>
                    {g.keys.filter((k) => keys.includes(k)).length} / {g.keys.length}
                  </span>
                </summary>
                {g.keys.map((k) => (
                  <div className={css.choice} key={k}>
                    <label>
                      <input type="checkbox" checked={keys.includes(k)} onChange={() => toggle(k)} />
                      {isGuide(k) && <small>{k} </small>}
                      {columnLabel(k)}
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
                <span>{columnLabel(k)}</span>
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
  competition,
  season,
}: {
  suggestions: Row[]
  active: Selection
  close: () => void
  season: string
  competition?: string
}) {
  const [all, setAll] = useState(false)
  const [rows, select] = useState<Row[]>([])
  const [picking, setPicking] = useState(true)
  return (
    <Modal title="Compare players" close={close} picking={picking} edit={() => setPicking(true)}>
      {picking ? (
        <ComparePicker competition={competition}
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
            {(all || active.keys.some((k) => isGuide(k) && tracking(k))) && (
              <small>{trackingNote}</small>
            )}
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
function filterColumns(raw: string): MetricKey[] {
  if (!raw) return []
  try {
    return [
      ...new Set(
        parsePlayerRules(raw)
          .rules.map((r) => r.field)
          .filter(filterMetric),
      ),
    ]
  } catch {
    return []
  }
}
type Props = {
  appliedRules?: string
  userId: string
  rows: Row[]
  directoryHref?: string
  competition?: string
  season?: string
  updating?: boolean
  sort: ReturnType<typeof parseDirectorySort>
  onSort: (sort: string) => void
  profileHref: (id: string) => string
  renderForm: (r: Row) => ReactNode
}
export default function PlayerMetrics({
  appliedRules = '',
  userId,
  rows,
  directoryHref = '/scouting/players',
  competition,
  season = '',
  updating = false,
  sort,
  onSort,
  profileHref,
  renderForm,
}: Props) {
  const storage = 'padel.player-metrics.v1:' + userId
  const [stored, setPrefs] = useState(() => fromRoute(read(storage)))
  const [issue, warn] = useState(false)
  const [dialog, open] = useState<'compare' | 'edit' | 'review' | null>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('metrics') === 'review'
      ? 'review'
      : typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('metrics') === 'edit'
        ? 'edit'
        : null,
  )
  const [trial, setTrial] = useState<Primary | null>(null)

  const [peek, setPeek] = useState<string | null>(null)
  const peekIndex = peek === null ? -1 : rows.findIndex((row) => row.id === peek)
  const filterKeys = filterColumns(appliedRules)
  const [useFilters, showFilters] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('metrics') === 'filtered',
  )
  const dynamic = !trial && useFilters && filterKeys.length > 0
  const prefs = trial
    ? { ...stored, active: { name: 'Custom', keys: presets[trial] } }
    : dynamic
      ? { ...stored, active: { name: 'Custom', keys: filterKeys } }
      : stored
  const { active, saved } = prefs
  useEffect(()=>{
    function restore(){
      setPrefs(fromRoute(read(storage)))
      showFilters(new URLSearchParams(location.search).get('metrics')==='filtered')
      setTrial(null)
    }
    window.addEventListener('popstate',restore)
    return ()=>window.removeEventListener('popstate',restore)
  },[storage])
  function commit(p: Preferences) {
    syncRoute(p.active)
    setTrial(null)
    showFilters(false)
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
  const guideGroup = Object.entries(guideViews).find(([, set]) => sameColumns(set, keys))?.[0]
  const hasTracking = keys.some((k) => isGuide(k) && tracking(k))
  const drag = useMetricDrag(keys, setDraft)
  const arranging = draft !== null
  const showBands = !arranging && active.name === 'Guide' && guideGroup === 'Rallies'
  useEffect(() => {
    if (!arranging) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setDraft(null)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [arranging])
  const { tabs, table } = useMetricMotion(
    active.name + (trial ?? '') + (guideGroup ?? '') + filterKeys.join(','),
    arranging,
    rows,
    sort.key + ':' + sort.direction,
  )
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
            onClick={() =>
              setDraft(
                active.name === 'Guide' && guideGroup
                  ? guideViews[guideGroup]
                  : Object.hasOwn(presets, active.name)
                    ? presets[active.name]
                    : active.keys,
              )
            }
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
              {filterKeys.length > 0 && (
                <button
                  type="button"
                  className="ui-btn"
                  data-variant="ghost"
                  aria-pressed={dynamic}
                  onClick={() => {
                    setTrial(null)
                    syncRoute(stored.active,!dynamic)
                    showFilters(!dynamic)
                  }}
                >
                  Filter metrics
                </button>
              )}
              {[...standard, ...saved, ...(stored.active.name === 'Custom' ? [stored.active] : [])].map(
                (set) => (
                  <button
                    key={set.name}
                    className="ui-btn"
                    data-variant="ghost"
                    aria-pressed={trial ? trial === set.name : !dynamic && active.name === set.name}
                    onClick={() =>
                      commit({
                        ...prefs,
                        active: standard.includes(set) ? presetOrder(set, prefs.orders) : set,
                      })
                    }
                  >
                    {set.name}
                  </button>
                ),
              )}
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
          {trial && (
            <div className={css.selection}>
              <b>Preview · {trial}</b>
              <button
                type="button"
                className="ui-btn"
                data-size="sm"
                data-variant="ghost"
                onClick={() => open('review')}
              >
                Back to comparison
              </button>
              <button
                type="button"
                className="ui-btn"
                data-size="sm"
                data-variant="ghost"
                onClick={() => setTrial(null)}
              >
                End preview
              </button>
            </div>
          )}
          {active.name === 'Guide' && (
            <div className={css.guideBar}>
              <div className={css.guideSections} role="group" aria-label="Metric guide sections">
                <button
                  type="button"
                  className="ui-btn"
                  data-size="sm"
                  aria-haspopup="dialog"
                  onClick={() => open('review')}
                >
                  Compare metrics
                </button>
                {Object.entries(guideViews).map(([name, set]) => (
                  <button
                    type="button"
                    className="ui-btn"
                    data-size="sm"
                    data-variant={name === guideGroup ? 'primary' : 'ghost'}
                    key={name}
                    aria-pressed={name === guideGroup}
                    onClick={() => commit({ ...prefs, active: { name: 'Guide', keys: set } })}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <small>
                {showBands ? <>Rally share · <b>Pair win rate</b> · Winners per 100 own shots. Select a shot range to sort by win rate. <RallyLegend /></> : 'Hover a heading for the formula or a number for the player’s breakdown. A dash means no eligible sample.'}
              </small>
            </div>
          )}
          {hasTracking && (
            <p className={css.pilotNote}>
              {trackingNote} Hover for coverage.
            </p>
          )}
          {issue && (
            <small role="status">Browser storage unavailable. Changes last until you leave this page.</small>
          )}
          <div className={css.selection}>
            {sort.key !== 'name' && sort.key !== 'scouted' && (isRallySort(sort.key) ? !showBands : !active.keys.includes(sort.key)) && (
              <b>
                Sorted by {sortLabel(sort.key)} {sort.direction === 'asc' ? '↑' : '↓'}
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
                  <MetricHeaders rallyBands={showBands}
                    key={active.name + guideGroup}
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
                    {showBands && <RallyCells sortKey={sort.key} summary={r.summary} benchmarks={r.benchmarks}/>}
                    {keys.map((k) => {
                      const n = value(k, r)
                      return (
                        <td key={k} data-sorted={(!arranging && sort.key === k) || undefined}>
                          {isGuide(k) ? (
                            <GuideCell column={k} row={r} text={format(k, r, n)} />
                          ) : k === 'form' ? (
                            renderForm(r)
                          ) : (
                            format(k, r, n)
                          )}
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
      {dialog === 'review' && (
        <MetricReview
          rows={updating ? [] : rows}
          season={season}
          initial={trial ?? primary.find((n) => n === active.name) ?? 'Overview'}
          close={() => open(null)}
          preview={(name) => {
            setTrial(name)
            open(null)
          }}
          metricText={(k, r) => format(k, r, value(k, r))}
        />
      )}
      {dialog === 'edit' && <Editor prefs={prefs} commit={commit} close={() => open(null)} />}
      {dialog === 'compare' && (
        <Comparison key={competition} competition={competition}
          suggestions={updating ? [] : rows}
          season={season}
          active={active}
          close={() => open(null)}
        />
      )}
    </section>
  )
}
