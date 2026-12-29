'use client'

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  type SortKey,
  sortColumns,
  rallyWinColumns,
  sortLabel,
  type parseDirectorySort,
} from '@/lib/scouting/intelligence/directory-sort'
import {
  hasRateBar,
  peerBandPoints,
  metrics,
  type MetricKey,
  type PlayerSummary,
} from '@/lib/scouting/intelligence/player-metrics'
import { winnerAssists } from '@/lib/scouting/intelligence/winner-assists'
import { isGuide } from '@/lib/scouting/intelligence/guide-metrics'
import { GuideContent as GuideExample } from './GuideCell'
import type { Row } from './Intelligence'
import css from './player-metrics.module.css'
import tip from './metric-headers.module.css'

type Props = {
  rallyBands?: boolean
  keys: MetricKey[]
  rows: Row[]
  sort: ReturnType<typeof parseDirectorySort>
  onSort: (sort: string) => void
  example: (k: MetricKey, r: Row) => string | null
}
type Guide = { column: SortKey; anchor: HTMLTableCellElement; pinned: boolean }

const definitions: Partial<Record<SortKey, string>> = {
  name: 'Select a player to preview their recent matches and performance. Click this heading to sort by name.',
  rank: 'Current world ranking, regardless of season.',
  smash: 'Direct smash winners divided by smash attempts.',
  smashEffect: 'Direct winners plus attributed opponent errors, divided by recorded smash attempts.',
  winners: 'Individual winners per 100 recorded points.',
  unforced: 'Unforced errors per 100 recorded points.',
  winRate: 'Share of completed scouted matches won by the pair.',
  impact: 'Average v1.5 impact per scouted match, including partial sessions.',
  balance:
    'Winners minus unforced errors. A positive value means the player hit more winners than unforced errors.',
}

const context: Partial<Record<MetricKey, string>> = {
  winners:
    'Uses every recorded point, including points where this player did not touch the ball. M06 uses only their own shots.',
  unforced:
    'Counts the player’s unforced misses. See M08 for the split between forced and unforced errors per 100 own shots.',
  createdRate: 'Counts an error under pressure by an opponent. M07 uses own shots as its denominator.',
  assists: 'Uses stored assist credits. M10 reconstructs the team sequence before a winner or forcing shot.',
  assistsRate: 'Uses saved credits per match point. M11 counts sequence assists per 100 own shots.',
  rally:
    'Only rallies with recorded touches qualify. M12 counts the valid serve once and checks the full sequence.',
  impact:
    'Pressure and assist weights affect this score. M02 is an unweighted count of production less unforced errors.',
  balance: 'M02 adds forced errors drawn before deducting the player’s unforced errors.',
  smash: 'Only direct winners qualify. M54 also credits a smash that immediately forces an error.',
  smashEffect: 'The credited error may be unforced. M54 only credits forced errors and direct winners.',
  winRate: 'Both partners receive the match result. In-progress matches do not enter this denominator.',
  saved: 'Pair result when facing a break point. M44 also includes tie-break, set and match points.',
  breaks:
    'Pair result when returning on a break point. M44 counts overlapping pressure situations only once.',
}
function calculation(k: MetricKey, s: PlayerSummary) {
  const x = s.extra
  const ratio = (n: number | undefined, d: number, multiply = false) =>
    n != null && d > 0
      ? n.toLocaleString('en') + ' ÷ ' + d.toLocaleString('en') + (multiply ? ' × 100' : '')
      : null
  switch (k) {
    case 'impact':
      return ratio(Number(s.impact.toFixed(2)), s.matches)
    case 'winners':
      return ratio(s.winners, s.points, true)
    case 'unforced':
      return ratio(s.unforced, s.points, true)
    case 'winRate':
      return ratio(s.wins, s.wins + s.losses)
    case 'smash':
      return ratio(s.smashWinners, s.smashes)
    case 'smashRate':
      return ratio(s.smashes, s.points, true)
    case 'smashEffect':
      return ratio(x?.smashPoints, s.smashes)
    case 'smashErrorRate':
      return ratio(x?.smashErrors, s.smashes)
    case 'createdRate':
      return ratio(x?.created, s.points, true)
    case 'assistsRate':
      return ratio(x?.assists, s.points, true)
    case 'forcedRate':
      return ratio(x?.forced, s.points, true)
    case 'recoveryRate':
      return ratio(x?.recovery, s.points, true)
    case 'balance':
      return s.winners + ' − ' + s.unforced
    case 'saved':
      return ratio(s.breakSaved, s.breakFaced)
    case 'breaks':
      return ratio(s.breakWon, s.breakTotal)
    case 'deciders':
      return ratio(s.goldenWon + s.starWon, s.goldenTotal + s.starTotal)
    case 'thirds':
      return x && ratio(x.thirdsWon, x.thirds)
    case 'tiebreak':
      return x && ratio(x.tiesWon, x.ties)
    case 'sets':
      return x && ratio(x.setsWon, x.sets)
    case 'comebacks':
      return x && ratio(x.comebacks, x.firstLost)
    case 'golden':
      return ratio(s.goldenWon, s.goldenTotal)
    case 'stars':
      return ratio(s.starWon, s.starTotal)
    case 'pointRate':
      return ratio(x?.pointsWon, s.points)
    case 'recoveredRate':
      return ratio(s.recovered, s.smashes)
    case 'rally':
      return ratio(s.rallyShots, s.rallySamples)
  }
}

function GuideContent({ column: k, rows, example }: Pick<Props, 'rows' | 'example'> & { column: SortKey }) {
  const metric = k === 'name' ? null : metrics[k]
  const sample = k === 'name' ? null : rows.find((row) => example(k, row) !== null)
  if (isGuide(k)) return <GuideExample column={k} row={sample ?? rows[0]} header />
  const comparison =
    sample &&
    [
      'sequenceAssists',
      'setupAssists',
      'sequencePer100',
      'setupPer100',
      'setupShare',
      'assistMatches',
    ].includes(k)
      ? winnerAssists((sample.summary as PlayerSummary).guide)
      : null
  const formula = k !== 'name' && sample ? calculation(k, sample.summary) : null
  return (
    <>
      <div className={tip.overline}>
        <strong>{metric?.label ?? 'Player'}</strong>
        {metric && metric.goal !== 'neutral' && (
          <span className={tip.goal}>
            {metric.goal === 'higher' ? '↑ Higher is better' : '↓ Lower is better'}
          </span>
        )}
      </div>
      <p>{definitions[k] ?? metric?.help}</p>
      {k !== 'name' && context[k] && <div className={tip.rule}>{context[k]}</div>}
      {k !== 'name' && hasRateBar(k) && (
        <div className={css.rateKey}>
          <span data-tone="better">Better</span>
          <span data-tone="close">Within {peerBandPoints} pp of peers</span>
          <span data-tone="worse">Worse</span>
        </div>
      )}
      {comparison && sample && (
        <p className={tip.scope}>
          {comparison.matches} of {sample.summary.matches} scouted matches ·{' '}
          {comparison.shots.toLocaleString('en')} own shots
          {comparison.sequence !== null && (
            <>
              {' '}
              · {comparison.reviewed}/{comparison.sequence} reviewed
            </>
          )}
        </p>
      )}
      {k !== 'name' && sample && (
        <div className={tip.example}>
          <span>{sample.people[0].name}</span>
          <div>
            {formula && <span>{formula} = </span>}
            <b>{example(k, sample)}</b>
          </div>
        </div>
      )}
      {sample && k !== 'name' && context[k] && (
        <p className={tip.scope}>
          {sample.summary.matches} scouted matches · {sample.summary.points.toLocaleString('en')} recorded
          points
        </p>
      )}
    </>
  )
}

// Keep hover state inside the header so the directory rows never rerender on pointer movement.
function SortArrow({ direction }: { direction: string }) {
  return (
    <span aria-hidden className={css.arrow} data-direction={direction}>
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M8 13V3m-4 4 4-4 4 4" />
      </svg>
    </span>
  )
}

function RallyHeaders({ sort, onSort }: Pick<Props, 'sort' | 'onSort'>) {
  return rallyWinColumns.map(({ key, label }) => {
    const current = sort.key === key
    const next = current && sort.direction === 'desc' ? 'asc' : 'desc'
    return (
      <th
        key={key}
        scope="col"
        aria-sort={current ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <div>
          <button
            type="button"
            className={'ui-btn ' + css.sort}
            data-variant="ghost"
            aria-label={'Sort by ' + sortLabel(key) + ', ' + (next === 'asc' ? 'ascending' : 'descending')}
            title={'Pair win rate · ' + (next === 'asc' ? 'Lowest first' : 'Highest first')}
            onClick={() => onSort(key + ':' + next)}
          >
            {label}
            <SortArrow direction={current ? sort.direction : next} />
          </button>
        </div>
      </th>
    )
  })
}

export default function MetricHeaders({ rallyBands, keys, rows, sort, onSort, example }: Props) {
  const [guide, setGuide] = useState<Guide | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  const dismiss = useCallback(() => {
    cancel()
    setGuide(null)
  }, [cancel])
  function enter(column: SortKey, anchor: HTMLTableCellElement, immediate = false) {
    cancel()
    if (guide?.pinned || guide?.column === column) return
    const show = () => setGuide({ column, anchor, pinned: false })
    if (immediate || guide) show()
    else timer.current = setTimeout(show, 210)
  }
  function leave() {
    cancel()
    if (!guide?.pinned) timer.current = setTimeout(() => setGuide(null), 140)
  }
  useEffect(() => cancel, [cancel])
  useEffect(() => {
    if (!guide) return
    const events = new AbortController()
    const opts = { signal: events.signal, capture: true }
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') dismiss()
      },
      opts,
    )
    window.addEventListener('scroll', dismiss, opts)
    window.addEventListener('resize', dismiss, opts)
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (
          e.target instanceof Node &&
          !guide.anchor.contains(e.target) &&
          !panel.current?.contains(e.target)
        )
          dismiss()
      },
      opts,
    )
    return () => events.abort()
  }, [guide, dismiss])
  useLayoutEffect(() => {
    const el = panel.current
    if (!guide || !el) return
    const r = (guide.anchor.firstElementChild ?? guide.anchor).getBoundingClientRect()
    const center = r.left + r.width / 2
    const left = Math.max(10, Math.min(center - el.offsetWidth / 2, window.innerWidth - el.offsetWidth - 10))
    const above = r.top >= el.offsetHeight + 18
    const top = above ? r.top - el.offsetHeight - 5 : r.bottom + 5
    el.dataset.side = above ? 'above' : 'below'
    el.style.left = left + 'px'
    el.style.top = Math.max(8, Math.min(top, window.innerHeight - el.offsetHeight - 8)) + 'px'
    el.style.setProperty('--pointer', Math.max(18, Math.min(center - left, el.offsetWidth - 18)) + 'px')
  }, [guide, rows])
  return (
    <>
      {(['name', ...keys] as SortKey[]).map((k) => {
        const current = sort.key === k
        const next = current ? (sort.direction === 'asc' ? 'desc' : 'asc') : sortColumns[k].direction
        const label = k === 'name' ? 'Player' : metrics[k].label
        const active = guide?.column === k
        return (
          <Fragment key={k}><th
            scope="col"
            aria-sort={current ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
            className={tip.heading}
            data-hint={active || undefined}
            onMouseEnter={(e) => enter(k, e.currentTarget)}
            onMouseLeave={leave}
            onFocus={(e) => {
              if (e.target.matches(':focus-visible')) enter(k, e.currentTarget, true)
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) dismiss()
            }}
          >
            <div>
              <button
                className={'ui-btn ' + css.sort}
                data-variant="ghost"
                aria-label={'Sort by ' + label + ', ' + (next === 'asc' ? 'ascending' : 'descending')}
                aria-describedby={active ? id : undefined}
                onClick={() => {
                  dismiss()
                  onSort(k + ':' + next)
                }}
              >
                {label}
                <SortArrow direction={current ? sort.direction : next} />
              </button>
              {k !== 'name' && (
                <button
                  type="button"
                  className={tip.info}
                  aria-label={'About ' + label}
                  aria-pressed={!!(active && guide?.pinned)}
                  aria-describedby={active ? id : undefined}
                  onMouseEnter={(e) => enter(k, e.currentTarget.closest('th')!, true)}
                  onClick={(e) => {
                    cancel()
                    if (active && guide?.pinned) dismiss()
                    else setGuide({ column: k, anchor: e.currentTarget.closest('th')!, pinned: true })
                  }}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    aria-hidden
                  >
                    <circle cx="8" cy="8" r="6.4" />
                    <path d="M8 7.3v3.5" strokeLinecap="round" />
                    <circle cx="8" cy="5" r=".9" fill="currentColor" stroke="none" />
                  </svg>
                </button>
              )}
            </div>
          </th>{rallyBands && k === 'name' && <RallyHeaders sort={sort} onSort={value => { dismiss(); onSort(value) }} />}</Fragment>
        )
      })}
      {guide &&
        createPortal(
          <div
            key={guide.column}
            ref={panel}
            id={id}
            role="tooltip"
            data-metric-pinned={guide.pinned || undefined}
            className={
              tip.card +
              (isGuide(guide.column) || (guide.column !== 'name' && context[guide.column])
                ? ' ' + tip.detail
                : '')
            }
            onMouseEnter={cancel}
            onMouseLeave={leave}
          >
            <GuideContent column={guide.column} rows={rows} example={example} />
          </div>,
          document.body,
        )}
    </>
  )
}
