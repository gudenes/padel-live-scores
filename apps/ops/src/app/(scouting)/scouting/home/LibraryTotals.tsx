'use client'

import { useRef, useState } from 'react'
import type { LibraryPeriod, LibraryStats } from './library-stats'
import css from './home.module.css'

const metrics = [
  {
    id: 'minutes',
    title: 'Scouted match time',
    short: 'Match time',
    note: 'We add the official duration of each fully scouted match once, even when there’s no video. Matches with no recorded duration are excluded.',
  },
  {
    id: 'seconds',
    title: 'Recorded footage',
    short: 'Footage',
    note: 'We add the full runtime of every ready video, including breaks and alternate recordings. A video counts even when scouting is still in progress.',
  },
  {
    id: 'bytes',
    title: 'Video storage',
    short: 'Storage',
    note: 'The combined file size of ready match videos. Alternate recordings count separately. Pending and cancelled uploads are excluded. One GB is one billion bytes.',
  },
] as const
type Key = (typeof metrics)[number]['id']
const number = new Intl.NumberFormat('en-US')
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
function monthLabel(row: LibraryPeriod) {
  return row.month ? monthFormat.format(new Date(row.month + '-01')) : 'Undated'
}

export function metricValue(row: LibraryPeriod, key: Key) {
  if (key === 'bytes') {
    if (!row.sized) return '—'
    const unit = row.bytes >= 1e12 ? 'TB' : row.bytes >= 1e9 ? 'GB' : 'MB'
    const amount = row.bytes / (unit === 'TB' ? 1e12 : unit === 'GB' ? 1e9 : 1e6)
    return (
      (amount < 0.1
        ? '<0.1'
        : amount.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })) +
      ' ' +
      unit
    )
  }
  if (key === 'seconds' ? !row.recordings : !row.timed) return '—'
  const minutes = key === 'minutes' ? row.minutes : Math.round(row.seconds / 60)
  if (!minutes) return '<1m'
  return (
    (minutes >= 60 ? number.format(Math.floor(minutes / 60)) + 'h ' : '') +
    String(minutes % 60).padStart(minutes >= 60 ? 2 : 1, '0') +
    'm'
  )
}

const caption = (row: LibraryPeriod, key: Key) => {
  if (key === 'minutes')
    return number.format(row.timed) + ' of ' + number.format(row.matches) + ' matches timed'
  const known = key === 'bytes' ? row.sized : row.recordings
  if (known !== row.files) return known + ' of ' + row.files + ' videos measured'
  return key === 'bytes'
    ? number.format(row.files) + ' video files'
    : number.format(row.videoMatches) + ' matches on video'
}

export function LibraryTotals({ stats }: { stats: LibraryStats }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState(0)
  const metric = metrics[selected]
  const { total, months } = stats
  const dated = months.filter((m) => m.month).slice(-12)
  const peak = Math.max(1, ...months.map((row) => row[metric.id]))
  return (
    <section className={css.library} aria-label="All-time platform totals">
      <div className={css.libraryIntro}>
        <h2>Platform totals</h2>
        <span>All time</span>
      </div>
      {metrics.map((item, index) => {
        const max = Math.max(1, ...dated.map((m) => m[item.id]))
        return (
          <article key={item.id} data-metric={item.id}>
            <button
              className="ui-btn"
              data-size="sm"
              data-variant="ghost"
              aria-haspopup="dialog"
              aria-label={'Explore ' + item.title.toLowerCase() + ' by month'}
              onClick={() => {
                setSelected(index)
                dialog.current?.showModal()
              }}
            >
              {item.title}
              <span aria-hidden>→</span>
            </button>
            <strong>{metricValue(total, item.id)}</strong>
            <small>{caption(total, item.id)}</small>
            <div aria-hidden className={css.spark}>
              {dated.map((row, i) => (
                <i
                  key={row.month}
                  style={{
                    height: Math.max(4, (100 * row[item.id]) / max) + '%',
                    opacity: row[item.id] === max ? 1 : 0.52,
                    animationDelay: i * 34 + 'ms',
                  }}
                />
              ))}
            </div>
          </article>
        )
      })}
      <dialog
        ref={dialog}
        className={css.popup}
        data-metric={metric.id}
        aria-labelledby="library-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div>
          <div className={css.dialogHead}>
            Platform totals · All time
            <button
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Close platform totals"
              onClick={() => dialog.current?.close()}
            >
              ✕
            </button>
          </div>
          <div className={css.story}>
            <h2 id="library-title">{metric.title}</h2>
            <div className={css.metricTabs}>
              {metrics.map((item, i) => (
                <button
                  key={item.id}
                  className="ui-btn"
                  data-size="sm"
                  data-variant={i === selected ? 'primary' : 'ghost'}
                  aria-pressed={i === selected}
                  onClick={() => setSelected(i)}
                >
                  {item.short}
                </button>
              ))}
            </div>
            <div className={css.libraryFigure} aria-live="polite">
              <strong>{metricValue(total, metric.id)}</strong>
              <span>{caption(total, metric.id)}</span>
            </div>
            <p>{metric.note}</p>
            <h3>By match month</h3>
            <dl className={css.byMonth} key={metric.id}>
              {months
                .filter((row) => (metric.id === 'minutes' ? row.matches : row.files))
                .sort((a, b) => (b.month ?? '').localeCompare(a.month ?? ''))
                .map((row) => (
                  <div key={row.month ?? 'unknown'}>
                    <dt>{monthLabel(row)}</dt>
                    <dd>
                      <span>
                        <i style={{ width: (100 * row[metric.id]) / peak + '%' }} />
                      </span>
                      <b>{metricValue(row, metric.id)}</b>
                    </dd>
                  </div>
                ))}
            </dl>
          </div>
        </div>
      </dialog>
    </section>
  )
}
