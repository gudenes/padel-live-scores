'use client'
import { useUsage } from '@/components/analytics/AdminAnalytics'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Icon } from '@/components/IconSprite'
import { catalogUrl, type CatalogFilters } from '@/lib/scouting/match-catalog'
import type { PlayerOption, EventOption } from './match-options'
import PlayerDrawer, { useDrawer } from './players/PlayerDrawer'
import { tournamentTitle } from './TournamentFlag'
import MatchPortrait from './MatchPortrait'
import MatchFilters, { clearFilters, labels } from './MatchFilters'
import WatchlistFilter from './WatchlistFilter'
import css from './matches.module.css'

export default function MatchControls({
  userId,
  filters: f,
  players,
  events,
}: {
  userId: string
  filters: CatalogFilters
  players: PlayerOption[]
  events: EventOption[]
}) {
  const router = useRouter()
  const [busy, transition] = useTransition()
  const usage = useUsage()
  const [open, setOpen] = useState(false)
  const [draftQuery, setDraftQuery] = useState(f.q)
  const drawer = useDrawer()
  const strip = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [edges, setEdges] = useState({ prev: false, next: true })
  const tab = f.mine ? 1 : f.watchlist ? 2 : 0
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current)
  }
  useEffect(() => () => cancel(), [])
  useEffect(() => {
    const field = input.current
    if (field && field !== document.activeElement) field.value = f.q
  }, [f.q])
  useEffect(() => {
    const rail = strip.current!
    function refresh() {
      setEdges({ prev: rail.scrollLeft > 4, next: rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 4 })
    }
    const observer = new ResizeObserver(refresh)
    observer.observe(rail)
    rail.addEventListener('scroll', refresh, { passive: true })
    const active = rail.querySelector<HTMLElement>('[aria-pressed=true]')
    if (active) {
      const x = active.offsetLeft
      if (x < rail.scrollLeft || x + active.offsetWidth > rail.scrollLeft + rail.clientWidth)
        rail.scrollTo({ left: Math.max(0, x - rail.clientWidth / 2 + active.offsetWidth / 2) })
    }
    return () => {
      observer.disconnect()
      rail.removeEventListener('scroll', refresh)
    }
  }, [f.player, players])
  function navigate(changes: Partial<CatalogFilters>, replace = false) {
    cancel()
    const url = catalogUrl(f, { q: input.current?.value.trim() ?? f.q, ...changes, page: 1 })
    transition(() => {
      if (replace) router.replace(url, { scroll: false })
      else router.push(url, { scroll: false })
    })
  }
  function search() {
    const q = input.current?.value.trim() ?? ''
    if (q !== f.q) navigate({ q }, true)
  }
  const chips: { label: string; clear: Partial<CatalogFilters> }[] = []
  if (f.player)
    chips.push({
      label: players.find((p) => p.id === f.player)?.name || f.playerName || 'Player',
      clear: { player: '', playerName: '', outcome: '' },
    })
  if (f.tournament)
    chips.push({
      label: events.find((e) => e.id === f.tournament)?.name || 'Tournament',
      clear: { tournament: '' },
    })
  const ids = f.events.split(',').filter(Boolean)
  for (const id of ids) {
    const event = events.find((t) => t.id === id)
    chips.push({
      label: event ? tournamentTitle(event.name) + (event.year ? ' · ' + event.year : '') : 'Tournament',
      clear: { events: ids.filter((e) => e !== id).join(',') },
    })
  }
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    if (key === 'scouting' && f.scoutSource) continue
    if (key === 'scoutSource' && f.ultra) continue
    const name = labels[key].find(([v]) => v === f[key])?.[1]
    if (name) {
      const clear = key === 'ultra' || key === 'scoutSource'
        ? { ultra: '', scoutSource: '', scouting: '' }
        : { [key]: '' }
      chips.push({ label: name, clear })
    }
  }
  for (const key of ['tournamentLabel', 'tournamentQuery', 'date', 'scouter'] as const)
    if (f[key]) chips.push({ label: f[key], clear: { [key]: '' } })
  if (f.from || f.to)
    chips.push({
      label: f.from && f.to ? f.from + ' – ' + f.to : f.from ? 'From ' + f.from : 'Until ' + f.to,
      clear: { from: '', to: '' },
    })
  const close = () => {
    drawer.finish(() => setOpen(false))
  }
  const move = (step: number) => strip.current?.scrollBy({ left: step * strip.current.clientWidth * 0.8 })
  const chosen = players.find((p) => p.id === f.player)
  const portraits = players.slice(0, 32)
  if (chosen && !portraits.includes(chosen)) portraits.unshift(chosen)
  return (
    <div className={css.controls} aria-busy={busy}>
      <nav aria-label="Match views" className={css.tabs} data-tab={tab}>
        <Link
          className="ui-btn"
          data-variant="ghost"
          aria-current={tab === 0 ? 'page' : undefined}
          href={catalogUrl(f, { mine: '', watchlist: '', watched: '', player: '', page: 1 })}
          scroll={false}
        >
          Recent
        </Link>
        <Link
          className="ui-btn"
          data-variant="ghost"
          aria-current={tab === 1 ? 'page' : undefined}
          href={catalogUrl(f, { mine: '1', watchlist: '', watched: '', player: '', page: 1 })}
          scroll={false}
        >
          My scouts
        </Link>
        <WatchlistFilter userId={userId} filters={f} compact />
      </nav>
      <div className={css.carousel}>
        {edges.prev && (
          <button
            type="button"
            className={'ui-btn ' + css.prev}
            aria-label="Previous players"
            onClick={() => move(-1)}
          >
            ‹
          </button>
        )}
        <div className={css.strip} ref={strip} role="group" aria-label="Filter by player">
          <button
            className="ui-btn"
            data-variant="ghost"
            aria-pressed={!f.player}
            onClick={() => navigate({ player: '', playerName: '', outcome: '' })}
          >
            <span className={css.everyone}>
              <Icon id="users" />
            </span>
            Everyone
          </button>
          {portraits.map((p) => (
            <button
              type="button"
              key={p.id}
              title={p.name}
              aria-label={p.name}
              aria-pressed={p.id === f.player}
              className="ui-btn"
              data-variant="ghost"
              onClick={() =>
                navigate({
                  player: p.id === f.player ? '' : p.id,
                  playerName: p.id === f.player ? '' : p.name,
                  outcome: '',
                })
              }
            >
              <MatchPortrait name={p.name} photo={p.avatar_url} country={p.country} category={p.category} />
              <span className={css.shortName}>{p.name.split(' ').slice(1).join(' ') || p.name}</span>
            </button>
          ))}
        </div>
        {edges.next && (
          <button
            type="button"
            className={'ui-btn ' + css.next}
            aria-label="More players"
            onClick={() => move(1)}
          >
            ›
          </button>
        )}
      </div>
      <div className={css.searchBar}>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            cancel()
            search()
          }}
        >
          <Icon id="search" />
          <input
            ref={input}
            type="search"
            aria-label="Search players or tournaments"
            placeholder="Search players or tournaments"
            defaultValue={f.q}
            maxLength={100}
            onChange={(e) => {
              cancel()
              const term = e.target.value.trim()
              timer.current = setTimeout(search, term.length === 1 ? 600 : 350)
            }}
          />
        </form>
        <button
          type="button"
          className="ui-btn"
          data-variant={open ? 'primary' : 'default'}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            cancel()
            setDraftQuery(input.current?.value.trim() ?? f.q)
            usage?.('matches','filters_opened')
            setOpen(true)
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M3 6h3m5 0h10M3 12h10m5 0h3M3 18h3m5 0h10" />
            <circle cx="8.5" cy="6" r="2.5" />
            <circle cx="15.5" cy="12" r="2.5" />
            <circle cx="8.5" cy="18" r="2.5" />
          </svg>
          Filters{chips.length > 0 && <b>{chips.length}</b>}
        </button>
      </div>
      {chips.length > 0 && (
        <div className={css.chips} aria-label="Active filters">
          {chips.map(({ label, clear }, i) => (
            <button
              className="ui-btn"
              data-size="sm"
              key={label + i}
              aria-label={'Remove ' + label + ' filter'}
              onClick={() => navigate(clear)}
            >
              {label}
              <span aria-hidden="true">×</span>
            </button>
          ))}
          {chips.length > 1 && (
            <button
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              onClick={() => navigate({ ...clearFilters(f), q: f.q })}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {open && (
        <PlayerDrawer
          panel={drawer.ref}
          title="Match filters"
          subtitle="Narrow results by tournament, player or match details."
          close={close}
        >
          <MatchFilters
            filters={{ ...f, q: draftQuery }}
            events={events}
            players={players}
            close={close}
            apply={(next) =>
              drawer.finish(() => {
                setOpen(false)
                usage?.('matches','filters_applied')
                navigate(next)
              })
            }
          />
        </PlayerDrawer>
      )}
    </div>
  )
}
