'use client'
import { competitionQuery } from '@/lib/scouting/intelligence/competition'
import { useEffect, useRef, useState } from 'react'
import { guide, isGuide, tracking, trackingNote } from '@/lib/scouting/intelligence/guide-metrics'
import { metrics } from '@/lib/scouting/intelligence/player-metrics'
import {
  filterMetric,
  metricHint,
  metricLabel,
  metricSections,
  metricUnit,
  type FilterMetric,
} from '@/lib/scouting/intelligence/metric-filters'
import {
  fieldOperators,
  operators,
  parsePlayerRules,
  viewFields,
  type PlayerRules,
  type ViewRule,
} from '@/lib/scouting/intelligence/player-views'
import { serializeRules, type SavedSearch } from '@/lib/scouting/intelligence/saved-player-views'
import { birthFieldOptions } from '@/lib/scouting/intelligence/birthplace-fields'
import css from './player-views.module.css'

export function PickMetric({ choose, back }: { choose: (key: FilterMetric) => void; back: () => void }) {
  const [query, search] = useState('')
  const [group, select] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const terms = query.trim().toLowerCase().split(/\s+/)
  const selected = metricSections.filter((g) => (group ? g.name === group : g.scope !== 'Reference'))
  const sections = selected
    .map((g) => ({
      ...g,
      keys: g.keys.filter((k) => {
        const text = [g.scope, g.name, metricLabel(k), metrics[k].help].join(' ').toLowerCase()
        return terms.every((t) => text.includes(t))
      }),
    }))
    .filter((g) => g.keys.length)
  return (
    <div className={css.metricPicker}>
      <div className={css.pickerTop}>
        <input
          type="search"
          className="ui-input"
          aria-label="Search performance metrics"
          ref={input}
          placeholder="Search net impact, serve, M44…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Metric group"
          className="ui-input"
          value={group}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Current metrics</option>
          {metricSections.map((g) => (
            <option key={g.name} value={g.name}>
              {g.scope} · {g.name}
            </option>
          ))}
        </select>
      </div>
      <div className={css.results} key={query + group}>
        {!sections.length && <p>No matching metrics. Try another name or group.</p>}
        {sections.map((g) => (
          <section key={g.name}>
            <h3>
              {g.scope} · {g.name}
            </h3>
            {g.keys.map((k) => (
              <button
                type="button"
                className="ui-btn"
                data-variant="ghost"
                key={k}
                onClick={() => choose(k)}
                aria-label={'Choose ' + metricLabel(k)}
              >
                <span>
                  <b>{metricLabel(k)}</b>
                  {isGuide(k) && tracking(k) && <small>Pending validation · Limited tracking</small>}
                  <span>{isGuide(k) ? guide[k].help : metrics[k].help}</span>
                </span>
                <span aria-hidden>＋</span>
              </button>
            ))}
          </section>
        ))}
      </div>
      <footer className={css.actions}>
        <button type="button" className="ui-btn" data-variant="ghost" onClick={back}>
          Back to filters
        </button>
      </footer>
    </div>
  )
}

export function MetricRule({
  rule,
  index,
  update,
  remove,
  change,
  focus,
}: {
  rule: ViewRule
  index: number
  update: (change: Partial<ViewRule>) => void
  remove: () => void
  change: () => void
  focus: boolean
}) {
  const field = rule.field
  const input = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus) {
      root.current?.scrollIntoView?.({ block: 'nearest' })
      input.current?.focus({ preventScroll: true })
    }
  }, [field, focus])
  if (!filterMetric(field)) return null
  const unit = metricUnit(field)
  const hasValue = !['present', 'missing'].includes(rule.operator)
  return (
    <div className={css.metricRule} ref={root}>
      <div className={css.ruleTitle}>
        <button
          type="button"
          className="ui-btn"
          data-variant="ghost"
          data-size="sm"
          onClick={change}
          aria-label={'Change ' + metricLabel(field)}
        >
          {metricLabel(field)} <span aria-hidden>⌄</span>
        </button>
        <button
          type="button"
          className="ui-btn"
          data-variant="ghost"
          data-size="sm"
          aria-label={'Remove rule ' + (index + 1)}
          onClick={remove}
        >
          Remove
        </button>
      </div>
      <div className={css.pair}>
        <label>
          Condition
          <select
            className="ui-input"
            value={rule.operator}
            onChange={(e) => update({ operator: e.target.value as ViewRule['operator'] })}
          >
            {fieldOperators(field).map((v) => (
              <option key={v} value={v}>
                {operators[v]}
              </option>
            ))}
          </select>
        </label>
        {hasValue && (
          <label>
            Value{unit ? ' (' + unit + ')' : ''}
            <input
              className="ui-input"
              ref={input}
              type="text"
              inputMode="decimal"
              maxLength={18}
              placeholder={unit === '%' ? 'e.g. 55' : 'Enter value'}
              value={rule.value}
              onChange={(e) => update({ value: e.target.value.replace(',', '.') })}
            />
          </label>
        )}
      </div>
      <p>{metricHint(field)}</p>
    </div>
  )
}

function requestPath(draft: PlayerRules, criteria: SavedSearch, watched: string) {
  try {
    const rules = serializeRules(parsePlayerRules(serializeRules(draft)))
    const q = new URLSearchParams({
      countOnly: '1',
      year: criteria.year,
      gender: criteria.gender,
      filter: criteria.filter,
      q: criteria.q.trim(),
      rules,
    })
    new URLSearchParams(competitionQuery(criteria)).forEach((v,k)=>q.set(k,v))
    if (criteria.filter === 'watch') q.set('watched', watched)
    return '/api/internal/scouting-intelligence?' + q
  } catch {
    return ''
  }
}

export function CountPreview({
  draft,
  criteria,
  watched,
}: {
  draft: PlayerRules
  criteria: SavedSearch
  watched: string
}) {
  const path = requestPath(draft, criteria, watched)
  const [result, set] = useState<{ path: string; count?: number }>()
  useEffect(() => {
    if (!path) return
    const c = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(path, { signal: c.signal })
        if (!res.ok) throw Error()
        const { count } = await res.json()
        if (!c.signal.aborted) set({ path, count })
      } catch {
        if (!c.signal.aborted) set({ path })
      }
    }, 320)
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [path])
  const pilot = draft.rules.some((r) => isGuide(r.field) && tracking(r.field))
  return (
    <div className={css.previewCount} role="status">
      <strong>
        {!path
          ? 'Complete the rules to preview results'
          : result?.path !== path
            ? 'Counting players…'
            : result.count == null
              ? 'Preview unavailable'
              : result.count.toLocaleString('en') + ' matching player' + (result.count === 1 ? '' : 's')}
      </strong>
      {pilot && <small>{trackingNote}</small>}
    </div>
  )
}

export function AppliedRules({ raw, remove }: { raw: string; remove: (rules: string) => void }) {
  let view: PlayerRules
  try {
    view = parsePlayerRules(raw)
  } catch {
    return null
  }
  return (
    <div className={css.chips} aria-label="Applied rules">
      {view.rules.map(({ field, operator, value }, i) => {
        const title = filterMetric(field) ? metrics[field].label : viewFields[field]
        const suffix = filterMetric(field) ? metricUnit(field) : ''
        const condition =
          ({ gte: '≥', lte: '≤', is: '=' } as Record<string, string>)[operator] ?? operators[operator]
        const label =
          title + ' ' + condition + (value ? ' ' + (birthFieldOptions[field]?.[value] ?? value) + suffix : '')
        return (
          <span key={i}>
            {i > 0 && <small>{view.match === 'all' ? 'AND' : 'OR'}</small>}
            <button
              type="button"
              className="ui-btn"
              data-size="sm"
              data-variant="ghost"
              aria-label={'Remove ' + label}
              onClick={() => remove(serializeRules({ ...view, rules: view.rules.filter((_, j) => j !== i) }))}
            >
              {label} <span aria-hidden>×</span>
            </button>
          </span>
        )
      })}
    </div>
  )
}
