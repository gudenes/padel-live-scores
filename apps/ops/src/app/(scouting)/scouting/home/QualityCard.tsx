'use client'
import { useUsage } from '@/components/analytics/AdminAnalytics'
import { useRef } from 'react'
import { Icon } from '@/components/IconSprite'
import css from './home.module.css'

type Summary = { average: number | null; count: number; total: number }
type Props = Summary & {
  target: number
  meeting: number
  projects: (Summary & { name: string })[]
  band?: 'high' | 'fair' | 'low'
}
const display = (score: number | null) => (score === null ? '—' : score.toFixed(1) + '%')

export function QualityCard({ average, count, total, projects, band, target, meeting }: Props) {
  const usage = useUsage()
  const popup = useRef<HTMLDialogElement>(null)
  return (
    <article className={css.quality} data-quality={band}>
      <h2>Avg. data quality</h2>
      <div className={css.ring}>
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="44" />
          <circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray={(average ?? 0) + ' 100'} />
          <line
            x1="87"
            x2="100"
            y1="50"
            y2="50"
            strokeWidth="2.5"
            stroke="currentColor"
            transform={'rotate(' + target * 3.6 + ' 50 50)'}
          />
        </svg>
        <strong>
          {display(average)}
          <small>Target {target}%</small>
        </strong>
      </div>
      <button
        type="button"
        className="ui-btn"
        data-variant="ghost"
        data-size="sm"
        aria-haspopup="dialog"
        aria-label="View average data quality"
        onClick={() => {
          usage?.('home', 'data_quality')
          popup.current?.showModal()
        }}
      >
        {count} of {total} scored <span aria-hidden>→</span>
      </button>
      <dialog
        ref={popup}
        className={css.popup}
        aria-labelledby="average-heading"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div>
          <div className={css.dialogHead}>
            <Icon id="odds" />
            Data Quality v2
            <button
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Close quality details"
              onClick={() => popup.current?.close()}
            >
              ✕
            </button>
          </div>
          <div className={css.story}>
            <h2 id="average-heading">Average data quality</h2>
            <p>
              {count ? (
                <>
                  <b>{display(average)}</b> across {count} of {total} scouted matches. Each match counts once,
                  even if it belongs to multiple projects.
                </>
              ) : (
                'No verified quality scores are available for these projects yet.'
              )}
            </p>
            {average !== null && (
              <div className={css.targetSummary}>
                <b>
                  {average === target
                    ? 'On target'
                    : (Math.abs(average - target) < 0.05 ? '<0.1' : Math.abs(average - target).toFixed(1)) +
                      ' percentage points ' +
                      (average > target ? 'above' : 'below') +
                      ' target'}
                </b>
                <span>
                  {meeting} of {count} scored matches met the {target}% target.
                </span>
              </div>
            )}
            <dl className={css.qualityList}>
              {projects.map((p, i) => (
                <div key={i}>
                  <dt>
                    {p.name}
                    <small>
                      {p.count} of {p.total} scored
                    </small>
                  </dt>
                  <dd>{p.count ? display(p.average) : 'No score'}</dd>
                </div>
              ))}
            </dl>
            <p>
              Each Match Detail score gives equal weight to point coverage, field coverage and agreement with
              an independent review.
            </p>
            {total > count && (
              <p>
                {total - count} {total - count === 1 ? 'match has' : 'matches have'} no verified score for the
                current report. These matches still count toward scouting coverage.
              </p>
            )}
          </div>
        </div>
      </dialog>
    </article>
  )
}
