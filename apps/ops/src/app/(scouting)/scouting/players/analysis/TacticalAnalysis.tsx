'use client'

import { useEffect, useMemo, useLayoutEffect, useRef, useState } from 'react'
import ContextHint from '@/components/ContextHint'
import common from '@/app/(scouting)/scouting/players/shot-court.module.css'
import css from './tactical.module.css'
import DirectionModel, { palette, type Model } from './DirectionModel'
import type { Analysis, Direction } from '@/lib/scouting/intelligence/profile-analysis'
import SmashConversion, { smashHelp } from './SmashConversion'
import OpponentReturns from './OpponentReturns'

type Row = Direction
type Group = Model & {
  pooled: Direction[]
  key: string
  rows: Row[]
  targets: string[]
  total: number
  known: number
  won: number
}
const labels: Record<string, string> = {
  t: 'T',
  middle: 'Middle',
  wide: 'Wide',
  parallel: 'Parallel',
  cross_court: 'Cross-court',
  low: 'Low',
  lob: 'Lob',
  forehand: 'Forehand',
  backhand: 'Backhand',
}
const pct = (n: number, d: number) => (d ? Math.round((n * 100) / d) + '%' : '—')
const count = (rows: Row[]) => rows.reduce((n, x) => n + x.count, 0)
const wins = (rows: Row[]) => rows.reduce((n, x) => n + x.wins, 0)
function group(data: Analysis, key: string, title: string, side: number, returning = false): Group {
  const rows = returning ? data.return : data.serve.filter((s) => s.side === key)
  const targets = returning ? ['parallel', 'middle', 'cross_court'] : ['t', 'middle', 'wide']
  const known = count(rows.filter((x) => x.zone !== 'unknown'))
  const shares = targets.map((z) => (known ? count(rows.filter((x) => x.zone === z)) / known : 0))
  return {
    pooled: data.serve,
    key,
    title,
    side,
    returning,
    rows,
    targets,
    known,
    shares,
    total: count(rows),
    won: wins(rows),
  }
}
const details =
  'Direction mix counts identified shots. Win rates use the final point outcome. Unknown directions are included in totals. Paths illustrate the pattern. Serve sides use the receiving position or scoring sequence when known.'

function ReplyStats({ rows, active }: { rows: Row[]; active: string | null }) {
  return (
    <div className={css.details}>
      <div className={css.detailColumns}>
        <span>{active ? labels[active] + ' returns' : 'All returns'}</span>
        <span>Mix</span>
        <span>Win rate</span>
      </div>
      {(['flight', 'stroke'] as const).map((field) => (
        <div className={css.detailGroup} key={field}>
          {(field === 'flight' ? ['low', 'lob'] : ['forehand', 'backhand']).map((k) => {
            const subset = rows.filter((s) => s[field] === k)
            const n = count(subset),
              w = wins(subset)
            return (
              <div className={css.detailRow} key={k}>
                <span>{labels[k]}</span>
                <span>
                  {pct(n, count(rows))} <small>{n}</small>
                </span>
                <span>
                  {pct(w, n)}{' '}
                  {n > 0 && <small>{w}/{n}</small>}
                </span>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function Expand({ close = false }: { close?: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={close ? 'M5 5l10 10M5 15L15 5' : 'M12 3h5v5M17 3l-5 5M3 12v5h5M3 17l5-5'} />
    </svg>
  )
}

function Table({
  model,
  selected,
  change,
  preview,
  large = false,
}: {
  model: Group
  selected: number
  change: (i: number) => void
  preview: (i: number) => void
  large?: boolean
}) {
  const { rows, returning, targets, known, total, won } = model
  const chosen = targets[selected] ?? null
  const subset = chosen ? rows.filter((x) => x.zone === chosen) : rows
  const allSides = chosen ? model.pooled.filter((x) => x.zone === chosen) : model.pooled
  return (
    <div className={css.table}>
      <div className={css.columns}>
        <span>Direction</span>
        <span>{returning ? 'Return' : 'Serve'} mix</span>
        <span>Win rate</span>
      </div>
      <div onPointerLeave={() => preview(-1)}>
        {targets.map((z, i) => {
          const list = rows.filter((x) => x.zone === z),
            n = count(list),
            w = wins(list)
          return (
            <button
              type="button"
              className={css.row}
              key={z}
              disabled={!known}
              aria-pressed={selected === i}
              aria-label={!known ? labels[z] + ', direction unavailable' :
                labels[z] +
                ', mix ' +
                pct(n, known) +
                ', ' +
                n +
                ' of ' +
                known +
                ', win rate ' +
                pct(w, n) +
                ', ' +
                w +
                ' of ' +
                n +
                ' points won'
              }
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) preview(i)
              }}
              onFocus={() => preview(i)}
              onBlur={() => preview(-1)}
              onClick={() => {
                preview(-1)
                change(selected === i ? -1 : i)
              }}
            >
              <span className={css.label}>
                <i style={{ background: palette[i] }} />
                {labels[z]}
              </span>
              <span className={css.value}>
                <b>{pct(n, known)}</b>
                {known > 0 && <small>{n}/{known}</small>}
              </span>
              <span className={css.value}>
                <b>{pct(w, n)}</b>
                {n > 0 && <small>{w}/{n}</small>}
              </span>
            </button>
          )
        })}
      </div>
      <div className={css.result}>
        <span>Points won</span>
        <b>{pct(won, total)}</b>
        {total > 0 && <small>{won}/{total}</small>}
      </div>
      <div className={css.cover}>
        {known ? known + '/' + total + ' directions identified' : total ? 'Direction not recorded' : 'No eligible points'}
      </div>
      {large &&
        (returning ? (
          <ReplyStats rows={subset} active={chosen} />
        ) : (
          <div className={css.pooled} aria-live="polite">
            <span>{chosen ? labels[chosen] + ' · Both sides' : 'All serves · Both sides'}</span>
            <b>{pct(wins(allSides), count(allSides))}</b>
            <span>
              {wins(allSides)} of {count(allSides)} points won
            </span>
            {chosen && (
              <span>
                {pct(count(allSides), count(model.pooled.filter((x) => x.zone !== 'unknown')))} of identified
                serves
              </span>
            )}
          </div>
        ))}
    </div>
  )
}

function Overview({ model, open }: { model: Group; open: () => void }) {
  const [picked, setPicked] = useState(-1)
  const [over, setOver] = useState(false)
  const [preview, setPreview] = useState(-1)
  return (
    <div className={css.card} role="group" aria-label={model.title}>
      <button
        type="button"
        className={css.thumbnail}
        onClick={open}
        aria-label={'Expand ' + model.title + ' in 3D'}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) setOver(true)
        }}
        onPointerLeave={() => setOver(false)}
      >
        <span className={css.caption}>
          <b>{model.title}</b>
          <span>
            {model.total} {model.returning ? 'returns' : 'serves'}
          </span>
          <Expand />
        </span>
        <span className={css.picture} data-court={model.key}>
          <DirectionModel model={model} large={false} active={preview < 0 ? picked : preview} hover={over} />
        </span>
      </button>
      <Table model={model} selected={picked} preview={setPreview} change={setPicked} />
    </div>
  )
}

export default function TacticalAnalysis({
  data,
  year,
  matchScope,
}: {
  data: Analysis & { source: string }
  year?: string
  matchScope?: string
}) {
  const groups = useMemo(
    () => [
      group(data, 'left', 'Left serve', -1),
      group(data, 'right', 'Right serve', 1),
      group(data, 'return', 'Return', 1, true),
    ],
    [data],
  )
  const [focus, setFocus] = useState(-1)
  const [picked, setPicked] = useState(-1)
  const [preview, setPreview] = useState(-1)
  const [reset, setReset] = useState(0)
  const section = useRef<HTMLElement>(null)
  const startBox = useRef<DOMRect | null>(null)
  const last = useRef(-1)
  const [initialSide, setInitialSide] = useState('left')
  const [placement, setPlacement] = useState('all')
  const smashes = focus === 4
  const opponents = focus === 3
  const current = groups[focus]
  const active = current?.known ? (preview < 0 ? picked : preview) : -1
  function select(index: number, servePlacement = 'all') {
    if (index === focus) return
    if (!matchScope && (index >= 3 || focus >= 3))
      window.history.replaceState(
        null,
        '',
        index === 4 ? '#smash-conversion' : index === 3 ? '#opponent-returns' : '#serve-direction',
      )
    if (index === 3) setInitialSide(focus === 1 ? 'right' : 'left')
    setPlacement(servePlacement)
    const key = groups[focus < 0 ? index : focus]?.key
    startBox.current =
      index >= 3 || focus >= 3
        ? null
        : (section.current?.querySelector('[data-court="' + key + '"]')?.getBoundingClientRect() ?? null)
    last.current = focus
    setFocus(index)
    setPreview(-1)
    setPicked(-1)
  }
  useLayoutEffect(() => {
    const box = startBox.current,
      root = section.current
    if (!root) return
    if (focus >= 3) {
      const bounds = root.getBoundingClientRect()
      if (bounds.top < 72 || bounds.bottom > innerHeight - 8)
        root.scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
      return
    }
    if (!box) return
    startBox.current = null
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const target = root.querySelector<HTMLElement>(
      '[data-court="' + groups[focus < 0 ? last.current : focus].key + '"]',
    )
    if (!target) return
    if (!root.contains(document.activeElement)) {
      root
        .querySelector<HTMLButtonElement>('[aria-label="Court view"] button[aria-pressed="true"]')
        ?.focus({ preventScroll: true })
    }
    const next = target.getBoundingClientRect()
    if (!reduced && (focus < 0 || last.current < 0)) {
      const dx = box.left - next.left + (box.width - next.width) / 2
      const dy = box.top - next.top + (box.height - next.height) / 2
      const s = Math.min(box.width / next.width, box.height / next.height)
      target.animate(
        [{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')' }, { transform: 'none' }],
        { duration: 680, easing: 'cubic-bezier(.2,.82,.16,1)' },
      )
    }
    const bounds = root.getBoundingClientRect()
    if (bounds.top < 65 || bounds.bottom > innerHeight - 8)
      root.scrollIntoView({
        block: bounds.height > innerHeight - 90 ? 'start' : 'center',
        behavior: reduced ? 'instant' : 'smooth',
      })
  }, [focus, groups])
  useEffect(() => {
    if (matchScope) return
    const read = () => {
      if (
        location.hash === '#smash-conversion' ||
        location.hash === '#smash-replays' ||
        location.hash === '#smash-zones'
      )
        setFocus(4)
      else if (location.hash === '#opponent-returns') setFocus(3)
      else if (location.hash === '#return-direction') setFocus(2)
      else if (location.hash === '#serve-direction') setFocus(-1)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [matchScope])
  return (
    <section
      ref={section}
      id="serve-direction"
      className={common.panel + ' ' + css.panel}
      aria-label={smashes ? 'Smash analysis' : 'Serve and return'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !opponents) {
          if (picked >= 0) {
            setPicked(-1)
            setPreview(-1)
          } else if (current) select(-1)
        }
      }}
    >
      <header>
        <div className={css.heading}>
          <h2>{smashes ? 'Smash analysis' : 'Serve & return'}</h2>
          <button
            type="button"
            className={common.help}
            aria-label={smashes ? 'About smash conversion' : 'About serve and return'}
          >
            i
            <ContextHint
              label={smashes ? 'Smash analysis' : 'Serve and return'}
              text={
                smashes
                  ? smashHelp
                  : opponents
                    ? 'Only the selected player’s serves. Loss rate uses the final outcome for the serving pair, so returns may precede a later rally loss. Return direction is relative to the receiver. The court shows the player hitting the third shot, facing the net, using the match’s published shot map. Unmapped points include returns ending the point. Zones are 0–4, 4–7 and 7–10 m from the net. Includes provisional estimates.'
                    : details
              }
            />
          </button>
          <span>
            {matchScope || (data.matches + (data.matches === 1 ? ' match' : ' matches'))}
          </span>
        </div>
        <div className={common.switcher + ' ' + css.switcher} role="group" aria-label="Court view">
          {[matchScope ? 'All courts' : 'Overview', ...groups.map((g) => g.title), ...(matchScope ? [] : ['Opponent returns', 'Smashes'])].map((name, i) => (
            <button type="button" key={name} onClick={() => select(i - 1)} aria-pressed={focus === i - 1}>
              {name}
            </button>
          ))}
        </div>
      </header>
      {smashes ? (
        <SmashConversion attempts={data.attempts} />
      ) : opponents ? (
        <OpponentReturns points={data.replies} initial={placement} initialSide={initialSide} />
      ) : !current ? (
        <div className={css.grid}>
          {groups.map((model, i) => (
            <Overview key={model.key} model={model} open={() => select(i)} />
          ))}
        </div>
      ) : (
        <div className={css.focus}>
          <div className={css.stage} data-court={current.key}>
            <div className={css.tools}>
              <button
                type="button"
                className="ui-btn"
                data-variant="ghost"
                data-size="sm"
                onClick={() => setReset((r) => r + 1)}
                aria-label="Reset camera"
              >
                <svg
                  width="15"
                  height="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  viewBox="0 0 20 20"
                >
                  <path d="M4 8a6.6 6.6 0 1 1 1 6M4 3v5h5" />
                </svg>
                Reset
              </button>
              <button
                type="button"
                className="ui-btn"
                data-variant="ghost"
                data-size="sm"
                aria-label="Back to overview"
                onClick={() => select(-1)}
              >
                <Expand close />
              </button>
            </div>
            <DirectionModel model={current} active={active} large reset={reset} />
            <div className={css.guide}>
              {active < 0
                ? 'Drag to rotate'
                : labels[current.targets[active]] +
                  ' · ' +
                  pct(current.shares[active], 1) +
                  ' of identified ' +
                  (current.returning ? 'returns' : 'serves')}
            </div>
          </div>
          <div className={css.focusInfo} key={current.key}>
            <div className={css.caption}>
              <b>{current.title}</b>
              <span>
                {current.total} {current.returning ? 'returns' : 'serves'}
              </span>
            </div>
            <Table model={current} selected={current.known ? picked : -1} change={setPicked} preview={setPreview} large />
            {!matchScope && !current.returning && (
              <button
                type="button"
                className={css.explore}
                onClick={() => select(3, current.targets[picked])}
              >
                {picked < 0
                  ? 'Compare opponent returns'
                  : 'Opponent returns to ' + labels[current.targets[picked]] + ' serves'}{' '}
                <span>→</span>
              </button>
            )}
          </div>
        </div>
      )}
      <div className={css.foot}>
        <span>
          {smashes
            ? 'Locations show the player at contact. Fine lines connect offset markers to their original positions.'
            : opponents
              ? 'Final point outcomes · Third-shot positions are estimates'
              : 'Height shows direction mix · Paths are illustrative'}
        </span>
        <span>
          {data.source}{!matchScope && ' · ' + (year || 'All seasons')}
        </span>
      </div>
    </section>
  )
}
