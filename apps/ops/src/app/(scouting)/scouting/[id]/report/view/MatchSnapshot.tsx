'use client'

import { useState } from 'react'
import { serviceByPair } from '@/lib/scouting/team-comparison'
import { isClutchPoint } from '@/lib/scouting/methodology'
import type { ReportView } from '@/lib/scouting/report-view'
import { ArrowRight } from './Icons'
import css from './match-snapshot.module.css'

type Scope = ReportView['scopes'][string]
type Summary = Pick<Scope, 'rallySummary' | 'points' | 'teams' | 'service' | 'recap'>
export const destinations = {
  points: 'Team summary',
  service: 'Service breakdown',
  breaks: 'Break point review',
  clutch: 'Clutch point review',
  shots: 'Shot distribution',
  length: 'Rallies by shot count',
  pace: 'Rally pace',
  timing: 'Time between contacts',
}
type Metric = {
  target: keyof typeof destinations
  label: string
  values: string[]
  detail: string
  unit?: string
}
const count = (n: number) => n.toLocaleString('en-US')
const rate = (won: number, total: number) => (total ? ((100 * won) / total).toFixed(1) + '%' : '—')
const fraction = (won: number, total: number) => (total ? won + ' / ' + total : '—')

export function snapshotMetrics({ points, teams, service, rallySummary: s }: Summary): Metric[] {
  const clutch = points.filter(isClutchPoint)
  const serviceTotals = serviceByPair(service)
  const sides = teams.map((team, i) => ({
    ...team,
    ...serviceTotals[i],
    clutchWon: clutch.filter((p) => p.winner === team.team).length,
  }))
  const pairDetails = (pairs: string[]) => pairs.join('  ·  ')
  const metrics: Metric[] = [
    {
      target: 'points',
      label: 'Points won',
      values: sides.map((t) => count(t.won)),
      detail:
        'Share of all observed points won by each pair. ' +
        pairDetails(sides.map((t) => rate(t.won, points.length))),
    },
    {
      target: 'service',
      label: 'Service points won',
      values: sides.map((t) => rate(t.serviceWins, t.served)),
      detail:
        'Points won while serving, including tiebreaks. ' +
        pairDetails(sides.map((t) => fraction(t.serviceWins, t.served))),
    },
    {
      target: 'breaks',
      label: 'Break points converted',
      values: sides.map((t) => fraction(t.breaks, t.breakPoints)),
      detail: 'Breaks won out of opportunities on return. A dash means no chances.',
    },
    {
      target: 'clutch',
      label: 'Clutch points won',
      values: sides.map((t) => fraction(t.clutchWon, clutch.length)),
      detail: 'Break points, tiebreaks, set and match points. Each point counts once.',
    },
  ]
  if (!s) return metrics
  return metrics.concat([
    {
      target: 'shots',
      label: 'Shots tracked',
      values: [count(s.contacts)],
      detail:
        'All four players’ shots across ' + count(s.complete) + ' complete rallies, including valid serves.',
    },
    {
      target: 'length',
      label: 'Shots per rally',
      values: [s.length.toFixed(2)],
      detail: 'Shots tracked divided by complete rallies. First faults are excluded.',
    },
    {
      target: 'pace',
      label: 'Active pace',
      values: [s.pace?.toFixed(1) ?? '—'],
      unit: s.pace === null ? undefined : 'shots/min',
      detail: s.timed
        ? 'Shots per minute from serve to point end across ' +
          count(s.timed) +
          ' timed rallies. Breaks are excluded.'
        : 'No complete rallies with a recorded end time.',
    },
    {
      target: 'timing',
      label: 'Time between shots',
      values: [s.gaps.mean?.toFixed(2) ?? '—'],
      unit: s.gaps.mean === null ? undefined : 's',
      detail: 'Average of ' + count(s.gaps.count) + ' intervals between consecutive contacts within rallies.',
    },
  ])
}

export default function MatchSnapshot({
  data,
  scope,
  players,
  onOpen,
}: {
  data: Summary
  scope: string
  players: { name: string; shortName: string; avatar?: string | null }[]
  onOpen: (metric: Metric) => void
}) {
  const [active, inspect] = useState<number | null>(null)
  const metrics = snapshotMetrics(data)
  if (!data.points.length) return null
  const pairs = [players.slice(0, 2), players.slice(2, 4)]
  const s = data.rallySummary
  const coverage = s
    ? count(s.complete) +
      ' of ' +
      count(data.points.length) +
      ' rallies tracked · ' +
      count(s.timed) +
      ' timed'
    : 'Shot tracking unavailable for this selection.'
  const metricProps = (i: number) => ({
    'data-variant': 'ghost',
    'data-metric': metrics[i].target,
    'aria-label': metrics[i].label,
    'aria-description':
      metrics[i].values.join(' versus ') +
      '. ' +
      metrics[i].detail +
      ' Open ' +
      destinations[metrics[i].target],
    onClick: () => {
      inspect(null)
      onOpen(metrics[i])
    },
    'data-active': active === i,
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType !== 'touch') inspect(i)
    },
    onPointerLeave: () => inspect(null),
    onFocus: () => inspect(i),
    onBlur: () => inspect(null),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape' && active === i) {
        e.preventDefault()
        inspect(null)
      }
    },
  })
  const metricLabel = (index: number) => (
    <span className={css.label}>
      {metrics[index].label}
      <ArrowRight className={css.cue} size={14} />
      {active === index && (
        <span aria-hidden="true" className={css.preview}>
          View {destinations[metrics[index].target].toLowerCase()} →
        </span>
      )}
    </span>
  )
  return (
    <section className={'panel ' + css.snapshot} aria-label="Match snapshot">
      <div className={css.title}>
        <h2>
          Match snapshot <span>{scope === 'all' ? 'Full match' : 'Set ' + scope}</span>
        </h2>
        {s && (
          <button
            className="ui-btn"
            type="button"
            data-variant="ghost"
            data-size="sm"
            onClick={() => onOpen(metrics[4])}
          >
            Shot distribution →
          </button>
        )}
      </div>
      <div className={css.layout} data-recap={!!data.recap?.length}>
        <div className={css.numbers}>
          <div className={css.scoreboard}>
            <div className={css.teams}>
              <span>Pair</span>
              {pairs.map((side, k) => (
                <div key={k} className={css.pair}>
                  <div className={css.faces}>
                    {side.map((p) => (
                      <img
                        key={p.name}
                        alt=""
                        title={p.name}
                        src={p.avatar || '/scouting/player-placeholder.svg'}
                      />
                    ))}
                  </div>
                  <div>
                    {side.map((p) => (
                      <div key={p.name}>{p.shortName}</div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {metrics.slice(0, 4).map(({ label, values }, i) => (
              <button type="button" key={label} className={'ui-btn ' + css.column} {...metricProps(i)}>
                {metricLabel(i)}
                {values.map((value, k) => (
                  <strong key={k} aria-label={pairs[k].map((p) => p.name).join(' / ') + ' ' + value}>
                    {value}
                  </strong>
                ))}
              </button>
            ))}
          </div>
          {s && (
            <div className={css.rhythm}>
              {metrics.slice(4).map(({ label, values, unit }, i) => (
                <button type="button" key={label} className={'ui-btn ' + css.metric} {...metricProps(i + 4)}>
                  {metricLabel(i + 4)}
                  <span className={css.reading}>
                    <strong>{values[0]}</strong>
                    {unit && <span> {unit}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className={css.footer}>
            <span key={active ?? 'coverage'}>{active === null ? coverage : metrics[active].detail}</span>
          </div>
        </div>
        {!!data.recap?.length && (
          <aside className={css.recap} aria-label="Key moments">
            <h3>{scope === 'all' ? 'Match' : 'Set'} highlights</h3>
            <ul>
              {data.recap.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </section>
  )
}
