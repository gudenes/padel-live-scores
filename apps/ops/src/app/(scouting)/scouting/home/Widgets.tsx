import { useUsage } from '@/components/analytics/AdminAnalytics'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { Avatar } from '@/components/scouting/ProfileAvatar'
import { playerProfileHref } from '@/lib/scouting/navigation'
import type { CoveredPlayer, Snapshot } from './briefing'
import type { Catalog } from './catalog'
import css from './home.module.css'

import type { Directory } from './directory'
import type { Capture } from './capture-totals'
import { MetricLibrary } from './MetricLibrary'
import { CaptureNumber } from './CaptureCard'

const n = (value: number) => value.toLocaleString('en-US')
const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()

function People({ people, directory }: { people: CoveredPlayer[] | null; directory?: Directory | null }) {
  const usage = useUsage()
  const [projectTab, setProjectTab] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [showRows, setShowRows] = useState(false)
  const [least, setLeast] = useState(false)
  const covered = (people ?? []).filter((p) => p.completed)
  const thin = (people ?? []).filter((p) => p.completed < 2)
  const faces = (directory?.faces ?? covered.filter((p) => p.avatar_url)).slice(0, 5)
  const rows = (least ? [...thin].sort((a, b) => a.completed - b.completed) : (people ?? [])).filter((p) =>
    normalize(p.name).includes(normalize(query)),
  )
  return (
    <article className={css.peopleCard}>
      <h2>Player directory</h2>
      <div className={css.peopleFace}>
        <div>
          <strong>{directory ? n(directory.total) : '—'}</strong>{' '}
          <span>{directory ? n(directory.countries) + ' countries' : 'Directory unavailable'}</span>
        </div>
        <div className={css.faces} aria-hidden>
          {faces.map((p) => (
            <span key={p.id} data-category={p.category}>
              <Avatar p={p} />
            </span>
          ))}
        </div>
      </div>
      <button
        className="ui-btn"
        data-variant="ghost"
        data-size="sm"
        aria-haspopup="dialog"
        aria-label="Explore player coverage"
        onClick={() => {
          setShowRows(true)
          setProjectTab(!directory)
          setLeast(false)
          setQuery('')
          usage?.('home', 'player_directory')
          ref.current?.showModal()
        }}
      >
        Explore players <span aria-hidden>→</span>
      </button>
      <dialog
        ref={ref}
        className={css.popup}
        aria-labelledby="people-heading"
        onClose={() => setShowRows(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div>
          <div className={css.dialogHead}>
            Across Padel Labs
            <button
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Close player coverage"
              onClick={() => ref.current?.close()}
            >
              ✕
            </button>
          </div>
          <div className={css.story}>
            <h2 id="people-heading">Player directory</h2>
            {directory && people?.length ? (
              <div className={css.metricTabs}>
                <button
                  type="button"
                  className="ui-btn"
                  data-size="sm"
                  data-variant={!projectTab ? 'primary' : 'ghost'}
                  aria-pressed={!projectTab}
                  onClick={() => setProjectTab(false)}
                >
                  All profiles
                </button>
                <button
                  type="button"
                  className="ui-btn"
                  data-size="sm"
                  data-variant={projectTab ? 'primary' : 'ghost'}
                  aria-pressed={projectTab}
                  onClick={() => setProjectTab(true)}
                >
                  Recent projects
                </button>
              </div>
            ) : null}
            {!projectTab && directory ? (
              <div className={css.directorySummary}>
                <div className={css.directoryHero}>
                  <strong>{n(directory.total)}</strong> player profiles · {directory.countries} countries
                </div>
                <p>
                  Every profile in Players counts once, across all seasons and levels, including players
                  without a scouting report.
                </p>
                <dl className={css.qualityList}>
                  <div>
                    <dt>Men</dt>
                    <dd>{n(directory.men)}</dd>
                  </div>
                  <div>
                    <dt>Women</dt>
                    <dd>{n(directory.women)}</dd>
                  </div>
                  {directory.total > directory.men + directory.women && (
                    <div>
                      <dt>Category unlisted</dt>
                      <dd>{n(directory.total - directory.men - directory.women)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Profiles with a ranking</dt>
                    <dd>{n(directory.ranked)}</dd>
                  </div>
                </dl>
                <Link className="ui-btn" data-variant="primary" prefetch={false} href="/scouting/players">
                  Browse Players ↗
                </Link>
              </div>
            ) : people ? (
              <>
                <h3>Project coverage</h3>
                <p>
                  {covered.length} of {people.length} identified players have at least one fully scouted match
                  in these projects. Each match counts once per player.
                </p>
                <div className={css.metricTabs}>
                  <button
                    className="ui-btn"
                    data-size="sm"
                    data-variant={!least ? 'primary' : 'ghost'}
                    aria-pressed={!least}
                    onClick={() => setLeast(false)}
                  >
                    All players · {people.length}
                  </button>
                  <button
                    className="ui-btn"
                    data-size="sm"
                    data-variant={least ? 'primary' : 'ghost'}
                    aria-pressed={least}
                    onClick={() => setLeast(true)}
                  >
                    0–1 matches · {thin.length}
                  </button>
                </div>
                <input
                  className="ui-input"
                  type="search"
                  aria-label="Find a player"
                  placeholder="Find a player…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className={css.roll} key={String(least) + query}>
                  {showRows &&
                    rows.map((p) => (
                      <Link
                        className={css.person}
                        data-category={p.category}
                        key={p.id}
                        href={playerProfileHref([p.id])!}
                        prefetch={false}
                      >
                        <Avatar p={p} />
                        <b>{p.name}</b>
                        <span>
                          {p.completed} of {p.total} scouted
                        </span>
                        ↗
                      </Link>
                    ))}
                  {!rows.length && <p>No players match these filters.</p>}
                </div>
              </>
            ) : (
              <p>Player data unavailable. Refresh to retry.</p>
            )}
          </div>
        </div>
      </dialog>
    </article>
  )
}

export function Widgets({
  overview,
  directory,
  capture,
  quality,
  catalog,
}: {
  directory?: Directory | null
  capture?: Capture | null
  overview?: Snapshot | null
  quality?: React.ReactNode
  catalog?: Catalog
}) {
  return (
    <section aria-label="Scouting overview" className={css.widgets} data-quality={!!quality}>
      {quality}
      {catalog ? (
        <MetricLibrary groups={catalog} capture={capture} />
      ) : (
        capture !== undefined && (
          <article className={css.metricsCard}>
            <h2>Data points / match</h2>
            <CaptureNumber capture={capture} />
          </article>
        )
      )}
      {directory || overview?.people?.length ? (
        <People directory={directory} people={overview?.people ?? null} />
      ) : null}
    </section>
  )
}
