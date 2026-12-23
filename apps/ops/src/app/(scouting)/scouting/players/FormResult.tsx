'use client'

import Link from 'next/link'
import { createPortal } from 'react-dom'
import { useEffect, useId, useRef, useState } from 'react'
import { Country } from '@/components/scouting/ProfileAvatar'
import type { HistoryMatch } from '@/lib/scouting/intelligence/data'
import styles from './intelligence.module.css'
import css from './form-result.module.css'

export type FormMatch = Pick<HistoryMatch, 'id' | 'manual' | 'tournament' | 'date' | 'score'> &
  Partial<
    Pick<
      HistoryMatch,
      | 'round'
      | 'names'
      | 'winner'
      | 'countries'
      | 'level'
      | 'tournamentId'
      | 'tournamentCountry'
      | 'tournamentStart'
      | 'tournamentEnd'
      | 'tiebreaks'
    >
  >

export function matchHref(m: FormMatch, returnTo: string) {
  return (
    '/scouting/' +
    (m.manual ? 'manual/' : '') +
    encodeURIComponent(m.id) +
    '/report?returnTo=' +
    encodeURIComponent(returnTo)
  )
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Madrid',
})
export function matchMeta(m: FormMatch) {
  const date = m.date
    ? new Date(m.date.length === 10 ? m.date : m.date.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'))
    : null
  const round = m.round?.replace(/^semifinals?$/i, 'SF').replace(/^quarterfinals?$/i, 'QF')
  return [round, date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : m.date?.slice(0, 10)]
    .filter(Boolean)
    .join(' · ')
}

function shortName(name: string) {
  return name === 'Player to be confirmed' ? 'TBC' : name.trim().replace(/^(\S)\S+\s+/, '$1. ')
}

export function MatchLine({ m, won }: { m: FormMatch; won: boolean }) {
  return (
    <div className={css.meta}>
      <b data-won={won} aria-label={won ? 'Win' : 'Loss'}>
        {won ? 'W' : 'L'}
      </b>
      {matchMeta(m)}
    </div>
  )
}

export function MatchScore({ m }: { m: FormMatch }) {
  const sets = m.score
    .trim()
    .split(/\s+/)
    .map((s) => s.match(/^(\d+)[–—-](\d+)(?:[(](\d+)[)])?$/))
    .filter((s) => s !== null)
  return (
    <div className={css.teams}>
      {[0, 1].map((team) => {
        const names = m.names?.slice(team * 2, team * 2 + 2).filter(Boolean) ?? []
        const pair = names.join(' / ') || 'Team ' + (team + 1)
        const codes =
          m.countries
            ?.slice(team * 2, team * 2 + 2)
            .filter((code): code is string => !!code && /^[a-z]{2}$/i.test(code)) ?? []
        return (
          <div key={team} className={css.team} data-winner={m.winner ? m.winner === team + 1 : undefined}>
            {!!m.countries && (
              <span className={css.flags}>
                {codes.map((code, i) => (
                  <Country key={i + code} code={code} />
                ))}
              </span>
            )}
            <span className={css.pair} title={pair}>
              {names.length ? names.map(shortName).join(' / ') : pair}
            </span>
            {sets.length ? (
              sets.map((set, i) => {
                const diff = Number(set[1 + team]) - Number(set[2 - team])
                const tie =
                  diff < 0 && Number(set[1 + team]) === 6 && Number(set[2 - team]) === 7
                    ? (m.tiebreaks?.[i + 1] ?? set[3])
                    : null
                return (
                  <b key={i} data-set={diff === 0 ? 'tie' : diff > 0 ? 'won' : 'lost'}>
                    {set[team + 1]}
                    {tie != null && <sup>{tie}</sup>}
                  </b>
                )
              })
            ) : (
              <span aria-label="Score not recorded">—</span>
            )}
          </div>
        )
      })}
      {!sets.length && m.score && <small>{m.score}</small>}
    </div>
  )
}

type Props = {
  m: FormMatch
  won: boolean
  latest: boolean
  returnTo: string
  onNavigate?: () => void
}
export default function FormResult({ m, won, latest, returnTo, onNavigate }: Props) {
  const id = useId()
  const [anchor, setAnchor] = useState<HTMLAnchorElement | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const card = useRef<HTMLAnchorElement>(null)
  function cancel() {
    if (timer.current) clearTimeout(timer.current)
  }
  function show(el: HTMLAnchorElement) {
    cancel()
    setAnchor(el)
  }
  function leave() {
    cancel()
    timer.current = setTimeout(() => setAnchor(null), 100)
  }
  useEffect(() => {
    if (!anchor) return
    function hide(event: Event) {
      if (event.target instanceof Node && card.current?.contains(event.target)) return
      setAnchor(null)
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setAnchor(null)
      }
    }
    window.addEventListener('keydown', dismiss)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      cancel()
      window.removeEventListener('keydown', dismiss)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [anchor])

  const href = matchHref(m, returnTo)
  const label = [won ? 'Win' : 'Loss', m.tournament, matchMeta(m), m.score, latest ? 'Latest match' : null]
    .filter(Boolean)
    .join(' · ')
  function preview(el: HTMLAnchorElement) {
    // A native modal makes portals mounted outside it inert.
    const panel = el.closest('dialog')
    const bounds = panel?.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const width = Math.min(360, (bounds?.width ?? window.innerWidth) - 24)
    const center = r.left + r.width / 2 - (bounds?.left ?? 0)
    const left = Math.max(12, Math.min(center - width / 2, (bounds?.width ?? window.innerWidth) - width - 12))
    const above = r.top > window.innerHeight - r.bottom
    const placement = above
      ? { bottom: window.innerHeight - r.top + 7, maxHeight: r.top - 16 }
      : { top: r.bottom + 7, maxHeight: window.innerHeight - r.bottom - 16 }
    return createPortal(
      <Link
        ref={card}
        href={href}
        prefetch={false}
        tabIndex={-1}
        aria-label="Open match report"
        onNavigate={onNavigate}
        className={css.tooltip}
        style={{ position: panel ? 'absolute' : 'fixed', left, width, ...placement }}
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={cancel}
        onMouseLeave={leave}
      >
        <div role="tooltip" id={id}>
          <div className={css.header}>
            <b>{m.tournament}</b>
          </div>
          <MatchLine m={m} won={won} />
          <MatchScore m={m} />
          <div className={css.review}>Open match report ↗</div>
        </div>
      </Link>,
      panel ?? document.body,
    )
  }
  return (
    <>
      <Link
        prefetch={false}
        className={won ? styles.formWin : styles.formLoss}
        data-won={won}
        data-latest={latest}
        aria-label={label}
        aria-describedby={anchor ? id : undefined}
        href={href}
        onNavigate={onNavigate}
        onMouseEnter={(e) => show(e.currentTarget)}
        onMouseLeave={leave}
        onFocus={(e) => show(e.currentTarget)}
        onBlur={() => setAnchor(null)}
      >
        <span className={styles.sr}>{won ? 'Win' : 'Loss'}</span>
      </Link>
      {anchor && preview(anchor)}
    </>
  )
}
