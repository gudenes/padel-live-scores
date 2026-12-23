'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Avatar, Country } from '@/components/scouting/ProfileAvatar'
import { metrics, type MetricKey } from '@/lib/scouting/intelligence/player-metrics'
import type { Row } from './Intelligence'
import PlayerDrawer, { useDrawer } from './PlayerDrawer'
import { courtPosition } from '@/lib/scouting/intelligence/benchmarks'
import FormResult, { MatchLine, MatchScore, matchHref } from './FormResult'
import styles from './intelligence.module.css'
import { tournamentMatchesHref } from '@/lib/scouting/navigation'
import css from './player-peek.module.css'

type Props = {
  rows: Row[]
  index: number
  directoryHref: string
  season: string
  profileHref: (id: string) => string
  metricText: (k: MetricKey, row: Row) => string
  close: () => void
}
const highlights = { winners: 'winner', smash: 'smash', unforced: 'unforced', impact: 'impact' } as const
function country(code: string | null) {
  if (!code || !/^[a-z]{2}$/i.test(code)) return null
  return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase())
}

const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
function tournamentGroups(results: Row['recentForm']) {
  const groups = new Map<string, Row['recentForm']>()
  for (const m of results) {
    const key = m.tournamentId ?? m.tournament + '-' + m.date?.slice(0, 4)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(m)
  }
  return Array.from(groups.entries())
}
function eventDate(date?: string | null) {
  if (!date) return null
  const value = new Date(date)
  return Number.isFinite(value.getTime()) ? dayMonth.format(value) : null
}
function eventName(name: string) {
  return name === name.toUpperCase()
    ? name
        .toLowerCase()
        .replace(/\b[a-z]/g, (c) => c.toUpperCase())
        .replace(/\b(fip|ppl|wpt|a1)\b/gi, (s) => s.toUpperCase())
    : name
}
export default function PlayerPeek({
  rows,
  index,
  directoryHref,
  season,
  profileHref,
  metricText,
  close,
}: Props) {
  const drawer = useDrawer()
  const [at, setAt] = useState(index)
  const [opening, setOpening] = useState(false)
  const row = rows[at],
    p = row.people[0],
    results = row.recentForm
  const side = courtPosition(p.side)
  const hand = p.hand?.trim().toLowerCase()
  const profile = profileHref(row.id)
  function details(section: string, outcome?: string) {
    const [path, search] = profile.split('?')
    const params = new URLSearchParams(search)
    params.set('section', section)
    if (outcome) {
      params.set('outcome', outcome)
      params.set('points', '1')
      params.delete('shot')
    }
    return path + '?' + params.toString()
  }
  const navigating = () => setOpening(true)
  const facts = [
    country(p.country),
    side === 'right' ? 'Right side' : side === 'left' ? 'Left side' : null,
    hand === 'left'
      ? 'Left-handed'
      : hand === 'right'
        ? 'Right-handed'
        : hand === 'both'
          ? 'Ambidextrous'
          : null,
    p.height && p.height > 0 ? (p.height < 3 ? Math.round(p.height * 100) : p.height) + ' cm' : null,
  ].filter(Boolean)
  useEffect(() => {
    function browse(event: KeyboardEvent) {
      if (
        opening ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        !['ArrowRight', 'ArrowLeft'].includes(event.key)
      )
        return
      event.preventDefault()
      setAt((i) => Math.max(0, Math.min(rows.length - 1, i + (event.key === 'ArrowRight' ? 1 : -1))))
    }
    window.addEventListener('keydown', browse)
    return () => window.removeEventListener('keydown', browse)
  }, [rows.length, opening])
  return (
    <PlayerDrawer
      panel={drawer.ref}
      player
      title="Player preview"
      subtitle={
        (season ? season + ' season' : 'All seasons') +
        ' · ' +
        (at + 1) +
        ' of ' +
        rows.length +
        ' on this page'
      }
      close={() => drawer.finish(close)}
    >
      <div key={row.id} className={css.content} data-player-preview={row.id}>
        <section aria-live="polite" className={css.hero}>
          <Link
            href={profile}
            scroll={false}
            prefetch={false}
            onNavigate={navigating}
            aria-label={'Profile of ' + p.name}
          >
            <Avatar p={p} large />
          </Link>
          <div className={css.bio}>
            <h3>
              <Link href={profile} scroll={false} prefetch={false} onNavigate={navigating}>
                {p.name}
              </Link>
            </h3>
            {!!results.length && (
              <div
                className={styles.formResults + ' ' + css.form}
                role="group"
                aria-label="Recent form, newest on the right"
              >
                {[...results].reverse().map((m, i) => (
                  <FormResult
                    key={m.id}
                    m={m}
                    won={m.won}
                    latest={i === results.length - 1}
                    returnTo={directoryHref}
                    onNavigate={navigating}
                  />
                ))}
                <span className={styles.latestCue} aria-hidden>
                  →
                </span>
              </div>
            )}
            {!!facts.length && <p>{facts.join(' · ')}</p>}
          </div>
          {!!p.ranking && p.ranking > 0 && (
            <Link className={css.rank} href={profile} scroll={false} prefetch={false} onNavigate={navigating}>
              <small>World</small>#{p.ranking}
            </Link>
          )}
        </section>
        <section>
          <div className={css.label}>
            <h3>
              <Link href={details('scouting')} prefetch={false} onNavigate={navigating}>
                Performance ↗
              </Link>
            </h3>
            {row.summary.matches > 0 && row.summary.matches < 5 && <small>Small sample</small>}
          </div>
          {row.summary.points > 0 ? (
            <div className={css.stats}>
              {(Object.keys(highlights) as (keyof typeof highlights)[]).map((k) => (
                <Link
                  key={k}
                  title={metrics[k].help}
                  href={details('scouting', highlights[k])}
                  prefetch={false}
                  onNavigate={navigating}
                >
                  <span>{metrics[k].label}</span>
                  <strong>{metricText(k, row)}</strong>
                  {k === 'smash' && row.summary.smashes > 0 && (
                    <small>
                      {row.summary.smashWinners} / {row.summary.smashes}
                    </small>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <p className={css.empty}>No point data for this period.</p>
          )}
        </section>
        <section>
          <div className={css.label}>
            <h3>Latest matches</h3>
            {!!row.totalMatches && (
              <Link
                className={css.history}
                href={details('matches')}
                prefetch={false}
                onNavigate={navigating}
              >
                View all ({row.totalMatches}) →
              </Link>
            )}
          </div>
          {!results.length && <p className={css.empty}>No completed results for this period.</p>}
          {tournamentGroups(results).map(([key, matches]) => {
            const first = matches[0]
            const url = tournamentMatchesHref(first.tournamentId, first.tournament)
            const dates = [eventDate(first.tournamentStart), eventDate(first.tournamentEnd)]
              .filter(Boolean)
              .join(' – ')
            const info = [first.level?.replaceAll('_', ' '), dates].filter(Boolean).join(' · ')
            const title = (
              <>
                {first.tournamentCountry && /^[a-z]{2}$/i.test(first.tournamentCountry) && (
                  <Country code={first.tournamentCountry} />
                )}
                <div>
                  <b>{eventName(first.tournament)}</b>
                  {info && <small>{info}</small>}
                </div>
              </>
            )
            return (
              <div key={key} className={css.group}>
                {url ? (
                  <Link className={css.event} href={url} prefetch={false} onNavigate={navigating}>
                    {title}
                    <span aria-hidden>↗</span>
                  </Link>
                ) : (
                  <div className={css.event}>{title}</div>
                )}
                {matches.map((m) => (
                  <Link
                    key={m.id}
                    href={matchHref(m, directoryHref)}
                    prefetch={false}
                    onNavigate={navigating}
                    className={css.match}
                  >
                    <MatchLine m={m} won={m.won} />
                    <MatchScore m={m} />
                  </Link>
                ))}
              </div>
            )
          })}
        </section>
      </div>
      <footer className={css.actions} aria-busy={opening}>
        <button
          className="ui-btn"
          aria-label="Previous player"
          title="Previous player (←)"
          disabled={at === 0 || opening}
          onClick={() => setAt(at - 1)}
        >
          ←
        </button>
        <button
          className="ui-btn"
          aria-label="Next player"
          title="Next player (→)"
          disabled={at === rows.length - 1 || opening}
          onClick={() => setAt(at + 1)}
        >
          →
        </button>
        <Link
          prefetch={false}
          href={profile}
          scroll={false}
          className="ui-btn"
          data-variant="primary"
          onNavigate={navigating}
        >
          {opening ? 'Opening…' : 'Open full profile →'}
        </Link>
      </footer>
    </PlayerDrawer>
  )
}
