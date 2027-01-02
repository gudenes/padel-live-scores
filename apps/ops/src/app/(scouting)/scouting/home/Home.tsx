'use client'

import { useUsage } from '@/components/analytics/AdminAnalytics'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Icon } from '@/components/IconSprite'
import type { ProjectCounts, ProjectStatus } from '@/lib/scouting/projects/data'
import type { Snapshot } from './briefing'
import type { ProjectDetails } from './project-summary'
import { News } from './News'
import { LibraryTotals } from './LibraryTotals'
import type { LibraryStats } from './library-stats'
import type { Directory } from './directory'
import type { Capture } from './capture-totals'
import type { Catalog } from './catalog'
import { Widgets } from './Widgets'
import css from './home.module.css'

export type ProjectSummary = {
  id: string
  name: string
  scope: string
  description?: string
  details?: ProjectDetails
  upcoming?: boolean
  access: string
  counts: ProjectCounts | null
}

const stages: [ProjectStatus, string][] = [
  ['completed', 'Completed'],
  ['in_progress', 'In progress'],
  ['needs_review', 'Needs review'],
  ['not_started', 'Not started'],
]

const searchKey = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
const filters = ['All', 'Open', 'Upcoming', 'Finished'] as const
function projectStatus({ counts, upcoming }: ProjectSummary) {
  if (counts?.total && counts.completed === counts.total) return 'Finished'
  if (upcoming) return 'Upcoming'
  return counts ? 'Open' : null
}
function projectOrder(p: ProjectSummary) {
  const status = projectStatus(p)
  return status ? filters.indexOf(status) : 4
}

function Project({
  project,
  expanded,
  toggle,
  show,
}: {
  project: ProjectSummary
  expanded: boolean
  show: (stage?: ProjectStatus) => void
  toggle: () => void
}) {
  const { name, access, scope, counts } = project
  const [highlight, setHighlight] = useState<ProjectStatus | null>(null)
  return (
    <article className={css.project} data-done={!!counts?.total && counts.completed === counts.total}>
      <div className={css.row}>
        <div className={css.projectName}>
          <button
            type="button"
            className={'ui-btn ' + css.summaryTrigger}
            data-variant="ghost"
            aria-haspopup="dialog"
            aria-label={'Project summary for ' + name}
            onClick={() => show()}
          >
            {name} <span aria-hidden>ⓘ</span>
          </button>
          {access && (
            <span className={css.access}>
              <Icon id="users" />
              {access}
            </span>
          )}
        </div>
        {counts && counts.total > 0 && (
          <button
            className="ui-btn"
            data-variant="ghost"
            data-size="sm"
            onClick={toggle}
            aria-expanded={expanded}
            aria-label={'Scouting progress for ' + name}
          >
            <strong>{Math.round((counts.completed / counts.total) * 100)}%</strong>
            <span className={css.chevron} aria-hidden>
              ›
            </span>
          </button>
        )}
      </div>
      <p className={css.scope} title={scope}>
        {scope}
      </p>
      {!counts ? (
        <p role="status">Progress unavailable. Try refreshing.</p>
      ) : !counts.total ? (
        <p>No matches meet these rules yet.</p>
      ) : (
        <>
          <div className={css.progress} aria-hidden="true" data-segmented={counts.total <= 100}>
            {stages.map(
              ([key]) =>
                counts[key] > 0 && (
                  <i
                    key={key}
                    data-stage={key}
                    style={{
                      flex: counts[key],
                      opacity: highlight && counts[highlight] && highlight !== key ? 0.24 : 1,
                      backgroundSize: 100 / counts[key] + '% 100%',
                    }}
                  />
                ),
            )}
          </div>
          <p className={css.total}>
            <b>
              {counts.completed.toLocaleString('en-US')} of {counts.total.toLocaleString('en-US')}
            </b>{' '}
            matches scouted{' '}
            <span className={css.remaining}>
              {counts.total === counts.completed ? (
                <>
                  <Icon id="check" /> Finished
                </>
              ) : (
                (counts.total - counts.completed).toLocaleString('en-US') + ' left'
              )}
            </span>
          </p>
          {!!counts.excludedRetirements && (
            <p className={css.excluded}>{counts.excludedRetirements} retirement excluded from progress</p>
          )}
          <div className={css.fold} data-expanded={expanded} inert={!expanded} aria-hidden={!expanded}>
            <div>
              <div className={css.stages}>
                {stages
                  .filter(([key]) => counts[key] > 0)
                  .map(([key, label]) => (
                    <button
                      className="ui-btn"
                      data-variant="ghost"
                      data-size="sm"
                      type="button"
                      aria-haspopup="dialog"
                      key={key}
                      onMouseEnter={() => setHighlight(key)}
                      onMouseLeave={() => setHighlight(null)}
                      onFocus={() => setHighlight(key)}
                      onBlur={() => setHighlight(null)}
                      onClick={() => show(key)}
                      aria-label={name + ' · ' + counts[key] + ' ' + label}
                    >
                      <i data-stage={key} />
                      <b>{counts[key].toLocaleString('en-US')}</b>
                      {label}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </>
      )}
    </article>
  )
}

export function Home({
  projects,
  library,
  catalog,
  directory,
  capture,
  loading = false,
  overview,
  quality,
}: {
  projects: ProjectSummary[] | null
  library?: LibraryStats | null
  directory?: Directory | null
  capture?: Capture | null
  catalog?: Catalog
  loading?: boolean
  overview?: Snapshot | null
  quality?: React.ReactNode
}) {
  const usage = useUsage()
  const router = useRouter()
  const ref = useRef<HTMLDialogElement>(null)
  const [detail, setDetail] = useState<{ id: string; stage?: ProjectStatus }>()
  const selected = projects?.find((p) => p.id === detail?.id)
  function show(id: string, stage?: ProjectStatus) {
    setDetail({ id, stage })
    usage?.('home', 'project_summary')
    ref.current?.showModal()
  }
  useEffect(() => {
    if (!selected && ref.current?.open) ref.current.close()
  }, [selected])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<(typeof filters)[number]>('All')
  const [expanded, setExpanded] = useState<string[]>(
    () =>
      projects
        ?.filter((p) => projectStatus(p) === 'Open' && p.counts?.total)
        .slice(0, 1)
        .map((p) => p.id) ?? [],
  )
  const [pending, startRefresh] = useTransition()
  const [opening, startOpen] = useTransition()
  useEffect(() => {
    let last = Date.now()
    const refresh = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 15000) {
        last = Date.now()
        startRefresh(() => router.refresh())
      }
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [router])
  const text = searchKey(query)
  const results = projects
    ?.filter((p) => !text || searchKey(p.name + ' ' + p.scope).includes(text))
    .sort((a, b) => projectOrder(a) - projectOrder(b))
  const visible = results?.filter((p) => text || filter === 'All' || projectStatus(p) === filter)
  const matches = '/scouting?view=all' + (text ? '&q=' + encodeURIComponent(query.trim()) : '')
  const single = results?.length === 1 && text ? results[0] : null
  return (
    <>
      <form
        className={css.command}
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (single) show(single.id)
          else startOpen(() => router.push(matches))
        }}
      >
        <div className={css.input}>
          <Icon id="search" />
          <input
            disabled={loading}
            type="search"
            aria-label="Search projects or matches"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
            placeholder="Find a project or match…"
          />
        </div>
        <div className={css.links}>
          {!text && (
            <>
              <Link href="/scouting/projects">
                <Icon id="grid" />
                Projects
              </Link>
              <Link href="/scouting/players">
                <Icon id="users" />
                Players
              </Link>
              <Link href={matches}>
                <Icon id="list" />
                Matches
              </Link>
            </>
          )}
          {text && (
            <button className="ui-btn" data-variant="primary" type="submit" disabled={opening || loading}>
              {opening ? 'Opening…' : single ? 'View summary' : 'Search matches'} <span aria-hidden>→</span>
            </button>
          )}
        </div>
      </form>
      {library && !text && <LibraryTotals stats={library} />}
      {library === null && !text && (
        <p role="status" className={css.libraryError}>
          Platform totals unavailable. Refresh to retry.
        </p>
      )}
      {(overview || catalog || directory || capture) && !text && (
        <Widgets
          directory={directory}
          capture={capture}
          overview={overview}
          quality={quality}
          catalog={catalog}
        />
      )}
      <div className={css.columns}>
        <section className={css.panel} aria-busy={loading || pending}>
          <header>
            <h2>Project progress</h2>
            <button
              type="button"
              className="ui-btn"
              data-size="sm"
              data-variant="ghost"
              disabled={pending || loading}
              onClick={() => startRefresh(() => router.refresh())}
              aria-label="Refresh progress"
              title="Refresh progress"
            >
              <Icon id="retry" />
              {pending ? 'Updating…' : ''}
            </button>
            <Link className="ui-btn" data-size="sm" data-variant="ghost" href="/scouting/projects">
              All projects ↗
            </Link>
          </header>
          {!!projects?.length && !text && (
            <div className={css.projectFilters} role="group" aria-label="Recent projects">
              {filters.map((f) => (
                <button
                  className="ui-btn"
                  data-variant="ghost"
                  data-size="sm"
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                >
                  {f}{' '}
                  <span>
                    {f === 'All' ? projects.length : projects.filter((p) => projectStatus(p) === f).length}
                  </span>
                </button>
              ))}
            </div>
          )}
          {loading ? (
            <p className={css.empty} role="status">
              Loading scouting progress…
            </p>
          ) : !projects ? (
            <p className={css.empty} role="alert">
              Couldn’t load your projects. Refresh to try again.
            </p>
          ) : !projects.length ? (
            <div className={css.empty}>
              <h3>Track a player, pair or tournament tier</h3>
              <p>
                Projects collect matching fixtures and show which ones still need scouting. Projects shared
                with you appear here too.
              </p>
              <Link className="ui-btn" data-variant="default" href="/scouting/projects">
                Explore projects →
              </Link>
            </div>
          ) : !results?.length ? (
            <p className={css.empty} role="status">
              No recent project matches your search. Try Matches or open All projects.
            </p>
          ) : (
            <div key={text ? 'search' : filter} className={css.projectList}>
              {!visible?.length && (
                <p className={css.empty} role="status">
                  {filter === 'Upcoming'
                    ? 'No recent projects have a future start date.'
                    : 'No ' + filter.toLowerCase() + ' projects in this list.'}
                </p>
              )}
              {visible?.map((project) => (
                <Project
                  key={project.id}
                  project={project}
                  show={(stage) => show(project.id, stage)}
                  expanded={expanded.includes(project.id)}
                  toggle={() =>
                    setExpanded((old) =>
                      old.includes(project.id) ? old.filter((id) => id !== project.id) : [...old, project.id],
                    )
                  }
                />
              ))}
            </div>
          )}
        </section>
        <News />
      </div>
      <dialog
        ref={ref}
        className={css.popup}
        aria-labelledby="project-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div>
          <div className={css.dialogHead}>
            Project summary
            <button
              type="button"
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Close project summary"
              onClick={() => ref.current?.close()}
            >
              ✕
            </button>
          </div>
          {selected && (
            <ProjectOverview
              project={selected}
              stage={detail?.stage}
              choose={(stage) => setDetail({ id: selected.id, stage })}
            />
          )}
        </div>
      </dialog>
    </>
  )
}

function ProjectOverview({
  project,
  stage,
  choose,
}: {
  project: ProjectSummary
  stage?: ProjectStatus
  choose: (stage?: ProjectStatus) => void
}) {
  const { counts, details, name, scope, description } = project
  const info = details?.[stage ?? 'all']
  const label = stages.find(([key]) => key === stage)?.[1] ?? 'All matches'
  const matches = counts?.[stage ?? 'total'] ?? 0
  return (
    <div className={css.story}>
      <h2 id="project-title">{name}</h2>
      <p>{description || scope}</p>
      {!counts ? (
        <p>Progress unavailable. Try refreshing.</p>
      ) : !counts.total ? (
        <p>No matches meet these rules yet.</p>
      ) : (
        <>
          <div className={css.projectHero}>
            <div>
              <b>
                {counts.completed} of {counts.total} matches scouted
              </b>
              <strong>{Math.round((counts.completed / counts.total) * 100)}%</strong>
            </div>
            <div className={css.progress} aria-hidden>
              {stages.map(
                ([key]) => counts[key] > 0 && <i key={key} data-stage={key} style={{ flex: counts[key] }} />,
              )}
            </div>
            <span>
              {counts.completed === counts.total
                ? 'Finished'
                : counts.total - counts.completed + ' remaining'}
              {counts.excludedRetirements
                ? ' · ' + counts.excludedRetirements + ' retirement excluded from progress'
                : ''}
            </span>
          </div>
          <div className={css.stagePicker} role="group" aria-label="Summary by scouting status">
            <button
              className="ui-btn"
              data-size="sm"
              data-variant="ghost"
              aria-pressed={!stage}
              onClick={() => choose()}
            >
              All {counts.total}
            </button>
            {stages.map(
              ([key, text]) =>
                counts[key] > 0 && (
                  <button
                    key={key}
                    className="ui-btn"
                    data-size="sm"
                    data-variant="ghost"
                    aria-pressed={key === stage}
                    onClick={() => choose(key)}
                  >
                    <i data-stage={key} />
                    {text} {counts[key]}
                  </button>
                ),
            )}
          </div>
          <div aria-live="polite">
            <div className={css.projectFacts} key={label}>
              <b>
                {stage ? label + ' · ' : ''}
                {matches} {matches === 1 ? 'match' : 'matches'}
              </b>
              {info?.first && (
                <span>
                  {info.first}
                  {info.last !== info.first ? ' – ' + info.last : ''}
                </span>
              )}
              {info && info.timed > 0 ? (
                <p>
                  <strong>
                    {Math.floor(info.minutes / 60)}h {String(info.minutes % 60).padStart(2, '0')}m
                  </strong>{' '}
                  of match play{info.timed < matches && ' · ' + info.timed + ' of ' + matches + ' timed'}
                </p>
              ) : (
                <p>Match duration unavailable.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
