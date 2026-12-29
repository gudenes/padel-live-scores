'use client'
import { resetCompetition, type CompetitionOptions } from '@/lib/scouting/intelligence/competition'
import CompetitionFilters, {competitionLabel} from './CompetitionFilters'
import PlayerDrawer, { useDrawer } from './PlayerDrawer'
import { currentSeason } from '@/lib/scouting/intelligence/season'
import { useEffect, useState, useRef, useCallback } from 'react'
import Link from 'next/link'
import type { AccountPlayerView } from '@/lib/scouting/intelligence/account-player-views'
import PlayerFilters, { GenderFilter } from './PlayerFilters'
import { PickMetric, MetricRule, CountPreview, AppliedRules } from './MetricFilters'
import { filterMetric } from '@/lib/scouting/intelligence/metric-filters'
import BrandedSelect from './BrandedSelect'
import { birthFieldOptions } from '@/lib/scouting/intelligence/birthplace-fields'
import {
  fieldOperators,
  operators,
  parsePlayerRules,
  viewFields,
  type PlayerRules,
  type ViewField,
  type ViewRule,
} from '@/lib/scouting/intelligence/player-views'
import {
  defaultSearch,
  readSavedView,
  savedViewChanges,
  sameSearch,
  serializeRules,
  type SavedPlayerView,
  type SavedSearch,
} from '@/lib/scouting/intelligence/saved-player-views'
import styles from './player-views.module.css'
const blankRule = (): ViewRule => ({ field: 'birth_region', operator: 'is', value: '' })
export default function PlayerViews({
  years,
  competition,
  watchedIds = '',
  userId,
  active,
  activeId,
  search,
  onNavigate,
}: {
  competition?: CompetitionOptions
  watchedIds?: string
  years: string[]
  userId: string
  active: string
  activeId: string
  search: SavedSearch
  onNavigate: (changes: Record<string, string | null>) => void
}) {
  const key = 'pn-admin-player-views:' + userId
  const [views, setViews] = useState<AccountPlayerView[]>([])
  const [editing, setEditing] = useState(false),
    [id, setId] = useState(''),
    [name, setName] = useState('')
  const [draft, setDraft] = useState<PlayerRules>({ match: 'all', rules: [] })
  const [message, setMessage] = useState(''),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    [revision, setRevision] = useState(0)
  const writing = useRef(false)
  const drawer = useDrawer()
  const [picking, setPicking] = useState<number | null>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const [criteria, setCriteria] = useState(search)
  const close = () =>
    drawer.finish(() => {
      setEditing(false)
      setMessage('')
    })
  const seasons = [...new Set([currentSeason(), criteria.year, ...years].filter(Boolean))].sort().reverse()
  function reset() {
    setMessage('')
    setFocused(null)
    setCriteria({ ...defaultSearch, sort: search.sort })
    setDraft({ match: 'all', rules: [] })
  }
  const request = useCallback(
    async (body?: unknown) => {
      const response = await fetch('/api/internal/player-views', {
        method: body ? 'POST' : 'GET',
        cache: 'no-store',
        headers: { 'x-view-account': userId, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error ?? 'Could not sync your views. Please retry.')
      return result.views as AccountPlayerView[]
    },
    [userId],
  )
  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        let remote = await request()
        let warning = ''
        // Retain legacy data until the server acknowledges an idempotent import.
        try {
          const raw = localStorage.getItem(key)
          if (raw) {
            const local = JSON.parse(raw)
            if (!Array.isArray(local)) throw Error('Invalid browser views.')
            const legacy = local.map(readSavedView)
            if (legacy.length) remote = await request({ action: 'import', views: legacy })
            localStorage.removeItem(key)
          }
        } catch {
          warning =
            'Your account views are loaded, but browser views could not be migrated. They are retained here; retry to sync them.'
        }
        if (!cancelled) {
          setViews(remote)
          setReady(true)
          setMessage(warning)
        }
      } catch (e) {
        if (!cancelled) setMessage(e instanceof Error ? e.message : 'Could not load views.')
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [key, retry, request])
  useEffect(() => {
    if (!ready || editing) return
    let cancelled = false
    const refresh = () => {
      if (!writing.current && document.visibilityState === 'visible')
        void request()
          .then((v) => {
            if (!cancelled) setViews(v)
          })
          .catch(() => {
            if (!cancelled) setMessage('Could not refresh account views. Retry when connected.')
          })
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      cancelled = true
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [ready, editing, key, request])
  const selected =
    views.find((v) => v.id === activeId) ??
    views.find((v) => !!active && serializeRules(v) === active && sameSearch(v.search, search))
  const modified = !!selected && (serializeRules(selected) !== active || !sameSearch(selected.search, search))
  async function persist(body: unknown) {
    try {
      const next = await request(body)
      setViews(next)
      return true
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not save your view.')
      try {
        setViews(await request())
      } catch {}
      return false
    }
  }
  async function remove() {
    if (writing.current) return
    writing.current = true
    setBusy(true)
    try {
      if (await persist({ action: 'delete', id, revision }))
        drawer.finish(() => {
          openBuiltin('all')
          setMessage('View deleted from your account.')
        })
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  function openBuiltin(filter: string) {
    onNavigate({ ...defaultSearch, filter, rules: null, savedView: null, page: null })
    setEditing(false)
    setMessage('')
  }
  function openView(view: SavedPlayerView) {
    onNavigate({...resetCompetition,...savedViewChanges(view)})
    setEditing(false)
    setMessage('')
  }
  function edit(view?: AccountPlayerView) {
    setPicking(null)
    setFocused(null)
    setCriteria(search)
    setId(view?.id ?? '')
    setName(view?.name ?? '')
    setRevision(view?.revision ?? 0)
    try {
      setDraft(active ? parsePlayerRules(active) : { match: 'all', rules: [] })
    } catch {
      setDraft({ match: 'all', rules: [] })
    }
    setMessage('')
    setEditing(true)
  }
  function update(index: number, change: Partial<ViewRule>) {
    setMessage('')
    setDraft({ ...draft, rules: draft.rules.map((r, i) => (i === index ? { ...r, ...change } : r)) })
  }
  async function apply(save: boolean) {
    if (writing.current) return
    writing.current = true
    setBusy(true)
    try {
      const rules: PlayerRules = draft.rules.length
        ? parsePlayerRules(serializeRules(draft))
        : { match: 'all', rules: [] }
      if (save) {
        if (!name.trim()) throw Error('Give this view a name.')
        if (views.some((v) => v.id !== id && v.name.toLowerCase() === name.trim().toLowerCase()))
          throw Error('A view with this name already exists.')
        const view: SavedPlayerView = {
          ...rules,
          search: { ...criteria, q: criteria.q.trim() },
          id: id || crypto.randomUUID(),
          name: name.trim(),
        }
        if (!(await persist({ action: 'save', view, revision }))) return
        drawer.finish(() => {
          onNavigate({...resetCompetition,...savedViewChanges(view)})
          setEditing(false)
          setMessage('View saved to your account.')
        })
        return
      }
      drawer.finish(() => {
        onNavigate({
          ...resetCompetition,
          ...criteria,
          q: criteria.q.trim() || null,
          gender: criteria.gender || null,
          rules: serializeRules(rules) || null,
          savedView: id || null,
          page: null,
        })
        setEditing(false)
        setMessage('')
      })
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Check your rules.')
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  return (
    <section className={styles.panel} aria-label="Player views">
      <PlayerFilters competitionLabel={competitionLabel(search,competition)}
        key={search.q}
        search={search}
        years={years}
        views={views}
        busy={busy}
        value={selected?.id ?? (active ? 'unsaved' : search.filter)}
        navigate={onNavigate}
        edit={() => edit(selected)}
        choose={(id) => {
          const view = views.find((view) => view.id === id)
          if (view) openView(view)
          else if (id !== 'unsaved') {
            onNavigate({ filter: id, rules: null, savedView: null, page: null })
            setEditing(false)
            setMessage('')
          }
        }}
      />
      {active && !editing && (
        <AppliedRules raw={active} remove={(rules) => onNavigate({ rules: rules || null, page: null })} />
      )}
      {(selected || active) && !editing && (
        <div className={styles.context}>
          <div>
            <strong>{selected?.name ?? 'Unsaved view'}</strong>
            {modified && <span className={styles.modified}>Unsaved changes</span>}
            <small>
              {selected
                ? selected.rules.length +
                  ' custom rule' +
                  (selected.rules.length === 1 ? '' : 's') +
                  ' · Saved to your account'
                : 'Save these filters to use them again.'}
            </small>
          </div>
          <button
            type="button"
            className="ui-btn"
            data-variant="ghost"
            disabled={!ready || busy}
            onClick={() => edit(selected)}
          >
            {selected ? 'Edit view' : 'Save view'}
          </button>
        </div>
      )}
      {editing && (
        <PlayerDrawer
          panel={drawer.ref}
          title={picking !== null ? 'Choose a metric' : id ? 'Edit saved view' : 'Player filters'}
          subtitle={
            picking !== null
              ? 'Search the guide and existing table columns.'
              : 'Combine player details with performance thresholds.'
          }
          close={picking !== null ? () => setPicking(null) : close}
          busy={busy}
        >
          {picking !== null ? (
            <PickMetric
              back={() => setPicking(null)}
              choose={(field) => {
                const next = [...draft.rules]
                next[picking] = { field, operator: fieldOperators(field)[0], value: '' }
                setDraft({ ...draft, rules: next })
                setFocused(picking)
                setPicking(null)
                setMessage('')
              }}
            />
          ) : (
            <form
              aria-busy={busy}
              className={styles.editor}
              onSubmit={(e) => {
                e.preventDefault()
                void apply(false)
              }}
            >
              <fieldset disabled={busy} className={styles.editorFields}>
                <div className={styles.scroll}>
                  <label>
                    Player name
                    <input
                      value={criteria.q}
                      onChange={(e) => setCriteria({ ...criteria, q: e.target.value })}
                      placeholder="Search players…"
                    />
                  </label>
                  <div className={styles.genderGroup}>
                    <span>Gender</span>
                    <GenderFilter
                      value={criteria.gender}
                      onChange={(gender) => setCriteria({ ...criteria, gender })}
                    />
                  </div>
                  <div className={styles.pair}>
                    <label>
                      Season
                      <select
                        value={criteria.year}
                        onChange={(e) => setCriteria({ ...criteria, year: e.target.value, tournament: "" })}
                      >
                        {seasons.map((year) => (
                          <option key={year} value={year}>
                            {year} season
                          </option>
                        ))}
                        <option value="">All seasons</option>
                      </select>
                    </label>
                    <label>
                      Player pool
                      <select
                        value={criteria.filter}
                        onChange={(e) => setCriteria({ ...criteria, filter: e.target.value })}
                      >
                        <option value="all">All players</option>
                        <option value="scouted">With point data</option>
                        <option value="watch">My watchlist</option>
                      </select>
                    </label>
                  </div>
                  <CompetitionFilters scope={criteria} options={competition} year={criteria.year}
                    original={search} change={changes=>setCriteria({...criteria,...changes})} />
                  <div className={styles.ruleHeading}>
                    <strong>Filter rules</strong>
                    <div className={styles.ruleButtons}>
                      <button
                        type="button"
                        className="ui-btn"
                        data-size="sm"
                        data-variant="primary"
                        disabled={draft.rules.length >= 12}
                        onClick={() => setPicking(draft.rules.length)}
                      >
                        + Add metric
                      </button>
                      <button
                        type="button"
                        className="ui-btn"
                        data-size="sm"
                        disabled={draft.rules.length >= 12}
                        onClick={() => setDraft({ ...draft, rules: [...draft.rules, blankRule()] })}
                      >
                        + Add rule
                      </button>
                    </div>
                  </div>
                  {!draft.rules.length && (
                    <p className={styles.help}>
                      Combine metrics with nationality, ranking or court side. For example, try at least 5
                      scouted matches and a clutch win rate of 50% or more.
                    </p>
                  )}
                  {!!draft.rules.length && (
                    <BrandedSelect
                      label="Include players matching"
                      value={draft.match}
                      onChange={(value) => setDraft({ ...draft, match: value as PlayerRules['match'] })}
                      options={[
                        { value: 'all', label: 'All rules (AND)' },
                        { value: 'any', label: 'Any rule (OR)' },
                      ]}
                    />
                  )}
                  {draft.rules.map((rule, index) =>
                    filterMetric(rule.field) ? (
                      <MetricRule
                        key={index}
                        index={index}
                        rule={rule}
                        focus={focused === index}
                        change={() => setPicking(index)}
                        update={(part) => update(index, part)}
                        remove={() => {
                          setFocused(null)
                          setDraft({ ...draft, rules: draft.rules.filter((_, i) => i !== index) })
                        }}
                      />
                    ) : (
                      <div className={styles.rule} key={index}>
                        <BrandedSelect
                          label="Field"
                          value={rule.field}
                          onChange={(value) => {
                            if (value === 'metric') {
                              setPicking(index)
                              return
                            }
                            const field = value as ViewField
                            update(index, { field, operator: fieldOperators(field)[0], value: '' })
                          }}
                          options={[
                            { value: 'metric', label: 'Performance metric…' },
                            ...Object.entries(viewFields).map(([value, label]) => ({ value, label })),
                          ]}
                        />
                        <BrandedSelect
                          label="Condition"
                          value={rule.operator}
                          onChange={(value) => update(index, { operator: value as ViewRule['operator'] })}
                          options={fieldOperators(rule.field).map((value) => ({
                            value,
                            label: operators[value],
                          }))}
                        />
                        {rule.operator !== 'missing' &&
                          (birthFieldOptions[rule.field] ? (
                            <BrandedSelect
                              label="Value"
                              value={rule.value}
                              onChange={(value) => update(index, { value })}
                              options={[
                                { value: '', label: 'Select a value' },
                                ...Object.entries(birthFieldOptions[rule.field]).map(([value, label]) => ({
                                  value,
                                  label,
                                })),
                              ]}
                            />
                          ) : (
                            <label>
                              Value
                              <input
                                maxLength={500}
                                value={rule.value}
                                onChange={(e) => update(index, { value: e.target.value })}
                                placeholder={
                                  rule.operator === 'any'
                                    ? 'Separate values with commas'
                                    : rule.field === 'country'
                                      ? 'e.g. ES'
                                      : rule.field === 'category'
                                        ? 'men or women'
                                        : 'Enter value'
                                }
                              />
                            </label>
                          ))}
                        <button
                          type="button"
                          className="ui-btn"
                          data-variant="ghost"
                          aria-label={'Remove rule ' + (index + 1)}
                          onClick={() =>
                            setDraft({ ...draft, rules: draft.rules.filter((_, i) => i !== index) })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    ),
                  )}
                  {draft.rules.some((r) => r.field.startsWith('birth')) && (
                    <p>
                      Birth region includes proposed matches. Add “Birthplace status is Verified” with All
                      rules for verified-only results. Missing and unresolved birthplaces have no region.
                    </p>
                  )}
                  <div className={styles.save}>
                    <label>
                      {id ? 'View name' : 'Save as a view (optional)'}
                      <input
                        maxLength={80}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Catalunya players"
                      />
                    </label>
                    <p>Saved views are available on all your devices.</p>
                    {id && (
                      <button
                        type="button"
                        className="ui-btn"
                        data-variant="ghost"
                        disabled={busy}
                        onClick={() => void remove()}
                      >
                        Delete view
                      </button>
                    )}
                  </div>
                  {process.env.NODE_ENV === 'development' && (
                    <Link className={styles.previewLink} href="/scouting/players/birthplace-preview">
                      Review birthplace normalization ↗
                    </Link>
                  )}
                </div>
                {message && (
                  <div className={styles.error} role="alert">
                    {message}
                  </div>
                )}
                {draft.rules.some((r) => filterMetric(r.field)) && (
                  <CountPreview draft={draft} watched={watchedIds} criteria={criteria} />
                )}
                <footer className={styles.actions}>
                  <button type="button" className="ui-btn" data-variant="ghost" onClick={reset}>
                    Reset
                  </button>
                  <button type="button" className="ui-btn" data-variant="ghost" onClick={close}>
                    Cancel
                  </button>
                  {(id || name.trim()) && (
                    <button
                      type="button"
                      disabled={!ready || !name.trim()}
                      className="ui-btn"
                      onClick={() => void apply(true)}
                    >
                      {busy ? 'Saving…' : id ? 'Save changes' : 'Save view'}
                    </button>
                  )}
                  <button className="ui-btn" data-variant="primary" type="submit">
                    Apply filters
                  </button>
                </footer>
              </fieldset>
            </form>
          )}
        </PlayerDrawer>
      )}
      {message && !editing && <p role="status">{message}</p>}
      {!ready && !message && <p role="status">Loading saved views…</p>}
      {message && (!ready || message.includes('retry') || message.includes('Retry')) && (
        <button
          type="button"
          className="ui-btn"
          data-variant="ghost"
          disabled={busy}
          onClick={() => {
            setReady(false)
            setRetry((n) => n + 1)
          }}
        >
          Retry sync
        </button>
      )}
    </section>
  )
}
