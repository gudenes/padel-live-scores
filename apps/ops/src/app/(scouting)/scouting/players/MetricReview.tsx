'use client'

import { useState } from 'react'
import {
  metrics,
  presets,
  type MetricKey,
  type PlayerSummary,
} from '@/lib/scouting/intelligence/player-metrics'
import {
  guide,
  guideDetails,
  guideKeys,
  trackingNote,
  isGuide,
  type GuideKey,
} from '@/lib/scouting/intelligence/guide-metrics'
import {
  primary,
  areas,
  columns,
  distinct,
  repeats,
  appearances,
  filterGroup,
  crosswalk,
  previous,
  currentCount,
  rationale,
  forArea,
  reviewLabel,
  type Area,
  type Primary,
} from '@/lib/scouting/intelligence/metric-review'
import type { Row } from './Intelligence'
import PlayerDrawer, { useDrawer } from './PlayerDrawer'
import { TrackingFlag } from './TrackingFlag'
import css from './metric-review.module.css'

type Props = {
  rows: Row[]
  season: string
  initial: Primary
  close: () => void
  preview: (area: Primary) => void
  metricText: (key: MetricKey, row: Row) => string
}

export default function MetricReview({ rows, season, initial, close, preview, metricText }: Props) {
  const drawer = useDrawer()
  const [area, select] = useState<Area | 'All'>(initial)
  const [player, change] = useState('')
  const row =
    rows.find((r) => r.id === player) ??
    rows.find((r) => r.people[0].name === 'Arturo Coello') ??
    rows.find((r) => r.summary.matches > 0) ??
    rows[0]
  const facts = (row?.summary as PlayerSummary | undefined)?.guide
  const current = primary.find((name) => name === area)
  const entries = area === 'All' ? guideKeys : forArea(area)
  const label = (k: MetricKey) => reviewLabel(k)
  const number = (k: MetricKey) => (row ? metricText(k, row) : '—')
  const pair = (k: MetricKey) => (
    <span className={css.measure}>
      <span>
        {isGuide(k) && <em>{k} </em>}
        {label(k)}
      </span>
      <b>{number(k)}</b>
    </span>
  )
  function evidence(k: GuideKey) {
    const item = crosswalk[k],
      data = guideDetails(k, facts)
    return (
      <details key={k} className={css.definition}>
        <summary>
          <span className={css.code}>{k}</span>
          <b>{label(k)}</b>
          <span data-kind={item.decision} className={css.kind}>
            {item.decision}
          </span>
          <strong>{number(k)}</strong>
        </summary>
        <div className={css.notes}>
          <p>{item.note}</p>
          {data.coverage && <TrackingFlag coverage={data.coverage} />}
          {!!item.related.length && (
            <div className={css.related}>
              {item.related.map((key) => (
                <div key={key}>
                  {pair(key)}
                  <small>
                    {filterGroup(key)} filter ·{' '}
                    {appearances(key).length
                      ? 'Shown in ' + appearances(key).join(' and ')
                      : 'Optional column'}
                  </small>
                  <small>{metrics[key].help}</small>
                </div>
              ))}
            </div>
          )}
          <div className={css.calc}>
            <small>{filterGroup(k)} filter</small>
            <b>{guide[k].rule}</b>
            <div>
              {data.calc && data.result !== '—' ? data.calc + ' = ' : ''}
              <strong>{data.result}</strong>
            </div>
            <small>{data.result === '—' ? data.empty : data.scope}</small>
          </div>
        </div>
      </details>
    )
  }
  return (
    <PlayerDrawer
      panel={drawer.ref}
      wide
      title="Compare metrics"
      subtitle="Previous and current columns across the four main views"
      close={() => drawer.finish(close)}
    >
      <div className={css.top}>
        <label>
          Example player
          <select
            className="ui-input"
            value={row?.id ?? ''}
            onChange={(e) => change(e.target.value)}
            disabled={!row}
          >
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.people[0].name}
              </option>
            ))}
          </select>
        </label>
        <div>
          <b>{season || 'All seasons'}</b>
          <small>
            {row
              ? row.summary.matches +
                ' scouted matches · ' +
                row.summary.points.toLocaleString('en') +
                ' points'
              : 'No player on this page'}
          </small>
        </div>
      </div>
      <div role="group" aria-label="Review section" className={css.tabs}>
        {([...areas, 'All'] as const).map((name) => (
          <button
            className="ui-btn"
            type="button"
            key={name}
            data-size="sm"
            data-variant={area === name ? 'primary' : 'ghost'}
            aria-pressed={area === name}
            onClick={() => select(name)}
          >
            {name === 'All' ? 'All 44' : name}
          </button>
        ))}
      </div>
      <div key={area} className={css.body}>
        <details className={css.shared}>
          <summary>
            <b>
              {distinct.length} → {currentCount} distinct metrics
            </b>
            <span>{columns.length - distinct.length} repeated slots removed</span>
          </summary>
          <p>
            Overview, Attack, Defense and Pressure now have six different columns each. These metrics used to
            appear in more than one view.
          </p>
          {repeats.map((k) => (
            <div key={k}>
              <b>{label(k)}</b>
              <span>{primary.filter((n) => previous[n].includes(k)).join(' · ')}</span>
            </div>
          ))}
        </details>
        {current && (
          <>
            <h3>
              {current} <span>· 6 columns</span>
            </h3>
            <p>{rationale[current]}</p>
            <table className={css.matrix} aria-label={current + ' consolidation'}>
              <thead>
                <tr>
                  <th>Previous</th>
                  <th>Current</th>
                </tr>
              </thead>
              <tbody>
                {previous[current].map((k, i) => {
                  const next = presets[current][i],
                    changed = next !== k
                  return (
                    <tr key={k}>
                      <td>
                        {pair(k)}
                        {changed && (
                          <small>
                            {appearances(k).length ? 'Now in ' + appearances(k).join(' · ') : 'In Reference'}
                          </small>
                        )}
                      </td>
                      <td data-change={changed || undefined}>
                        {pair(next)}
                        {changed && <small>{filterGroup(next)}</small>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        )}
        <h3>
          Guide comparison <span>· {entries.length} measures</span>
        </h3>
        <p>
          Open a row to compare formulas and sample sizes. {trackingNote} A dash
          means no eligible data.
        </p>
        {entries.map(evidence)}
      </div>
      <div className={css.actions}>
        <small>Preview a view without changing your saved columns or filters.</small>
        {current && (
          <button
            type="button"
            className="ui-btn"
            data-variant="primary"
            onClick={() => drawer.finish(() => preview(current))}
          >
            Try {current} columns
          </button>
        )}
      </div>
    </PlayerDrawer>
  )
}
