'use client'
import { useState } from 'react'
import type { Facts } from '@/lib/scouting/intelligence/guide-facts'
import { guide, guideDetails, trackingKeys } from '@/lib/scouting/intelligence/guide-metrics'
import { TrackingFlag } from './TrackingFlag'
import css from './tracking-metrics.module.css'

const groups = [
  {
    title: 'Court position',
    keys: trackingKeys.filter((k) => guide[k].scope === 'court' && k !== 'M41' && k !== 'M52' && k !== 'M56'),
  },
  { title: 'Movement', keys: trackingKeys.filter((k) => guide[k].scope === 'paths') },
  { title: 'Shot outcomes', keys: trackingKeys.filter((k) => k === 'M41' || k === 'M52' || k === 'M56') },
]

type Props = {
  facts: Facts[]
  players?: { name: string }[]
  focused?: number | null
  totalMatches?: number
}

export default function TrackingMetrics({ facts, players, focused, totalMatches }: Props) {
  const [active, select] = useState(0)
  const entries = facts
    .map((f, i) => ({ f, name: players?.[i]?.name, i }))
    .filter(({ i }) => focused == null || focused === i)
  const matches = entries[0]?.f.pilotMatches
  if (!matches) return null
  const group = groups[active]
  return (
    <section className={css.panel} aria-label="Tracking metrics">
      <div className={css.heading}>
        <h3>Tracking metrics</h3>
        <span>
          {totalMatches != null
            ? matches + ' of ' + totalMatches + ' scouted matches'
            : 'Full match' + (entries.length === 1 ? ' · ' + entries[0].name : '')}
        </span>
      </div>
      <div className={css.modes} role="group" aria-label="Tracking metric groups">
        {groups.map(({ title, keys }, index) => (
          <button
            type="button"
            className="ui-btn"
            data-size="sm"
            key={title}
            data-variant={active === index ? 'primary' : 'ghost'}
            aria-pressed={active === index}
            onClick={() => select(index)}
          >
            {title} · {keys.length}
          </button>
        ))}
      </div>
      <p className={css.hint}>Limited coverage · Open a metric to check the sample and calculation.</p>
      <div className={css.table} data-multi={entries.length > 1}>
        {entries.length > 1 && (
          <div className={css.labels}>
            <span>Full match</span>
            {entries.map(({ name, i }) => (
              <strong key={i} title={name}>
                {name?.split(' ').at(-1)}
              </strong>
            ))}
          </div>
        )}
        {group.keys.map((k) => {
          const values = entries.map(({ f, name, i }) => ({ ...guideDetails(k, f), name, i }))
          const common = values.every(v => v.coverage === values[0].coverage)
          return (
            <details className={css.row} key={k}>
              <summary>
                <span>{guide[k].label}</span>
                {values.map(({ result, i, name }) => (
                  <b key={i} aria-label={name && name + ' ' + result}>
                    {result}
                  </b>
                ))}
              </summary>
              <div className={css.explanation}>
                <strong>
                  {k} · {guide[k].help}
                </strong>
                <div>{guide[k].rule}</div>
                <TrackingFlag coverage={common ? values[0].coverage : undefined} />
                {values.map(({ i, name, calc, result, coverage, empty, breakdown }) => (
                  <div key={i} className={css.detail}>
                    {values.length > 1 && <strong>{name}</strong>}
                    {!common && <div className={css.sample}>{coverage}</div>}
                    <div className={css.formula}>
                      {result === '—' ? empty : (calc ? calc + ' = ' : '') + result}
                    </div>
                    {breakdown.map(([label, val]) => (
                      <div key={label} className={css.line}>
                        <span>{label}</span>
                        <b>{val}</b>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </details>
          )
        })}
      </div>
    </section>
  )
}
