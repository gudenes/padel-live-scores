'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from 'react'
import { goals, rankingGoal, rankMoments, type Goal } from './moment-ranking'
import { Icon } from '@/components/IconSprite'
import {
  durationGroup,
  lengths,
  momentGroups,
  rallyLength,
  momentCaption,
  runtime,
  type Length,
} from './moments'
import MatchSelector from './MatchSelector'
import { HighlightDeck, ShotRail } from './ShotRail'
import ShotPlaceholders from './ShotPlaceholders'
import ShotFilters from './ShotFilters'
import {
  flatten,
  labels,
  outcomes,
  emptyFilters,
  filterShots,
  type Entry,
  type Clip,
  type Point,
} from './catalog'
import Viewer, { type PlayerSelection } from './Viewer'
import dynamic from 'next/dynamic'
import type { Idea } from './reel-ideas'
import type { Language } from './reel-tactics'
import type { Selection } from './ReelEditor'
import { canMix, mixChallenges, type Challenge } from './quiz-outcomes'
const ReelEditor = dynamic(() => import('./ReelEditor'), { ssr: false })
import s from './explorer.module.css'

type LibraryView = 'shots' | 'moments'

type Props = {
  entries: Entry[]
  current: Entry
  points: Point[]
  canReview: boolean
  initialPlayer: string
  canCreate: boolean
  frames: boolean
  automatic?: boolean
  picks: { number: number; title: string }[]
  available: boolean
}
const button = { className: 'ui-btn', 'data-size': 'sm', 'data-variant': 'ghost' } as const
const title = (c: Clip) => c.name.split(' ').at(-1) + ' · ' + (labels[c.shot] ?? c.shot)
const count = (n: number) => n.toLocaleString('en-US')
// Browser lazy loading can fetch several whole shelves, including cards
// clipped by a horizontal scroller. Only mount nearby images.
function Still({ src, label, hero }: { src?: string; label: string; hero: boolean }) {
  const box = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(hero)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    if (!src || near || !box.current) return
    if (typeof IntersectionObserver === 'undefined') {
      const id = requestAnimationFrame(() => setNear(true))
      return () => cancelAnimationFrame(id)
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setNear(true)
      },
      { rootMargin: '120px' },
    )
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [src, near])
  return (
    <span ref={box} className={s.still} data-pending={src && state === 'loading' ? '' : undefined}>
      {(!src || state === 'error') && <span aria-hidden>{label}</span>}
      {src && near && state !== 'error' && (
        <Image
          draggable={false}
          unoptimized
          width={hero ? 960 : 320}
          height={hero ? 540 : 180}
          alt=""
          src={src}
          loading={hero ? 'eager' : 'lazy'}
          onLoad={() => setState('ready')}
          onError={() => setState('error')}
        />
      )}
    </span>
  )
}

function Shelf({
  name,
  items,
  render,
  play,
  expand,
  challenge,
}: {
  name: string
  items: Clip[]
  render: (c: Clip, index: number) => React.ReactNode
  play: () => void
  expand: () => void
  challenge?: () => void
}) {
  if (!items.length) return null
  return (
    <section className={s.shelf}>
      <header>
        <h2>
          {name} <small>{count(items.length)}</small>
        </h2>
        {challenge && <button {...button} data-variant="primary" onClick={challenge}>
          {name === 'Smash recoveries' ? 'Smash quiz mix' : 'Pressure quiz mix'}
        </button>}
        <button {...button} onClick={play}>
          ▶ Play all
        </button>
        <button {...button} onClick={expand}>
          See all
        </button>
      </header>
      <ShotRail name={name} total={items.length} render={(limit) => items.slice(0, limit).map(render)} />
    </section>
  )
}

export default function Explorer({
  entries,
  current,
  points,
  canReview,
  initialPlayer,
  canCreate,
  frames,
  automatic,
  picks,
  available,
}: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [selection, select] = useOptimistic(current)
  const [filters, setFilters] = useState({ ...emptyFilters, player: initialPlayer })
  const params = useSearchParams()
  const view = params.get('view')
  const moments = view === 'moments' || (view !== 'shots' && !initialPlayer)
  const [length, setLength] = useState<Length>('All')
  const [category, setCategory] = useState<keyof ReturnType<typeof momentGroups> | null>(null)
  const goal = moments ? rankingGoal(params.get('rank')) : null
  function rankBy(next: Goal | null) {
    const url = new URL(window.location.href)
    if (next) url.searchParams.set('rank', next)
    else url.searchParams.delete('rank')
    window.history.replaceState(null, '', url)
    setLimit(24)
  }
  const mode: LibraryView = moments ? 'moments' : 'shots'
  const [shift, setShift] = useState<LibraryView | null>(null)
  function switchView(next: LibraryView) {
    setShift(next)
    const url = new URL(window.location.href)
    url.searchParams.set('view', next)
    window.history.replaceState(null, '', url)
    setLimit(24)
  }
  const [showAll, setShowAll] = useState(false)
  const [limit, setLimit] = useState(24)
  const clips = useMemo(() => flatten(points, current.players), [points, current])
  const groups = useMemo(() => momentGroups(clips), [clips])
  const rallies = groups['All rallies']
  const [editor, setEditor] = useState<Selection | null>(() => {
    const point = params.get('quiz')
    if (!canCreate || !point || params.get('match') !== current.id) return null
    const clip = rallies.find(c => String(c.point.number) === point)
    const type = params.get('question')
    const question = type === 'smash' || type === 'pressure' || type === 'player' ? type : 'shot'
    const queue = question === 'shot' || question === 'player' ? undefined : mixChallenges(rallies, question, clip)
    return clip ? { clip, mode: 'Full rally', question, quizLanguage: params.get('lang') === 'es' ? 'es' : 'en',
      queue: queue?.[0] === clip ? queue : undefined } : null
  })
  const create = canCreate ? (clip: Clip, mode: string, idea?: Idea, language?: Language) =>
    setEditor({ clip, mode, question: idea?.kind, quizLanguage: language, ideaIndex: idea?.index }) : undefined
  const [viewer, setViewer] = useState<PlayerSelection | null>(null)
  const byKey = useMemo(() => new Map(clips.map((c) => [c.key, c])), [clips])
  const update = (patch: Partial<typeof filters>) => {
    setShowAll(false)
    setFilters({ ...filters, ...patch })
    setLimit(24)
  }
  const browse = moments ? !goal && !category && length === 'All' : !showAll && !Object.values(filters).some(Boolean)
  const filtered = useMemo(() => groups[category ?? 'All rallies'].filter(c =>
    length === 'All' || durationGroup(c) === length), [groups, category, length])
  const ranked = useMemo(() => goal ? rankMoments(filtered, current.players, goal) : null,
    [filtered, current.players, goal])
  const results = moments ? (ranked?.map(row => row.clip) ?? filtered) : filterShots(clips, current.players, filters)
  const winners = groups['Winning finishes']
  const covers = new Map(picks.map((p) => [p.number, p.title]))
  const curated = picks.flatMap(
    (p) => clips.find((c) => c.point.number === p.number && c.outcome !== 'live') ?? [],
  )
  const highlights = curated.length
    ? curated
    : [...(winners.length ? winners : rallies)]
        .sort((a, b) => b.point.items.length - a.point.items.length)
        .slice(0, 7)
  function open(list: Clip[], index = 0, auto = false, trigger?: HTMLButtonElement) {
    const source = trigger?.querySelector<HTMLElement>('.' + s.still) ?? undefined
    const poster = source?.querySelector('img')?.currentSrc
    setViewer({ list, index, auto, source, poster, moments: moments ? { titles: covers, ranking: ranked ?? undefined } : undefined })
  }
  const [featured, setFeatured] = useState(0)
  const feature = highlights[featured]
  const step = (direction: number) =>
    setFeatured((i) => (i + direction + highlights.length) % highlights.length)
  const video = '/api/internal/match-video/' + current.id + '/playback?kind=canonical&video=' + current.video
  const report = '/scouting/' + current.id + '/report'
  const poster = (c: Clip, hero: boolean) =>
    frames
      ? '/scouting/shot-explorer/frame?video=' +
        current.video +
        '&revision=' +
        current.revision +
        '&key=' +
        c.point.number +
        '-' +
        (hero && (automatic || covers.has(c.point.number)) ? 'cover' : c.index) +
        (automatic ? '&auto=1' : '')
      : undefined
  function still(c: Clip, hero = false) {
    const src = poster(c, hero)
    return <Still key={src} src={src} label={labels[c.shot] ?? c.shot} hero={hero} />
  }
  function tile(c: Clip, index: number, list: Clip[]) {
    const pick = ranked?.[index]
    const caption = moments
      ? momentCaption(c, covers.get(c.point.number))
      : {
          title: title(c),
          detail: [c.side, c.style, outcomes[c.outcome]].filter(Boolean).join(' · '),
        }
    return (
      <article className={s.card} key={c.key}>
        <button
          {...button}
          className={'ui-btn ' + s.tile}
          onClick={(e) => open(list, index, false, e.currentTarget)}
        >
          <span className={s.image}>
            {still(c)}
            {pick && <span className={s.rankBadge} data-top={index < 3}>#{index + 1}</span>}
            <span className={s.play}>▶</span>
            <span className={s.caption}>
              S{c.point.set} · P{c.point.number}
              <span>{moments ? runtime(c) : 'Shot ' + (c.index + 1)}</span>
            </span>
          </span>
          <strong>{pick?.hook ?? caption.title}</strong>
          <small className={pick ? s.signals : undefined}>{pick?.detail ?? caption.detail}</small>
        </button>
      </article>
    )
  }
  function startQuiz(question: Challenge) {
    const queue = mixChallenges(rallies, question)
    if (queue.length) setEditor({ clip: queue[0], queue, question, mode: 'Full rally', quizLanguage: 'en' })
  }
  function shelf(name: string, items: Clip[], expand: () => void) {
    const kind = name === 'Smash recoveries' ? 'smash' : name === 'Pressure points' ? 'pressure' : null
    return (
      <Shelf
        key={name}
        name={name}
        items={items}
        render={(c, i) => tile(c, i, items)}
        play={() => open(items, 0, true)}
        expand={expand}
        challenge={canCreate && kind && canMix(rallies, kind) ? () => startQuiz(kind) : undefined}
      />
    )
  }
  function shotShelf(name: string, patch: Partial<typeof filters>) {
    return shelf(name, filterShots(clips, current.players, { ...emptyFilters, ...patch }), () =>
      update(patch),
    )
  }
  function showMoments(name: keyof typeof groups | null) {
    setCategory(name)
    setLength('All')
    setLimit(24)
  }
  const heading = (
    <>
      <div className={s.top}>
        <h1>
          Shot Explorer<span>.</span>
        </h1>
        {!pending && (
          <span role="status">
            {count(clips.length)} shots · {points.length} points
          </span>
        )}
        <div className={s.links} inert={pending}>
          {initialPlayer && (
            <Link
              {...button}
              href={
                '/scouting/shot-explorer?match=' + current.id + '&view=' + (moments ? 'moments' : 'shots')
              }
            >
              All matches
            </Link>
          )}
          <Link {...button} prefetch={false} href={report}>
            Match report ↗
          </Link>
        </div>
      </div>
      <MatchSelector
        entries={entries}
        current={selection}
        pending={pending}
        choose={(match) => {
          const params = new URLSearchParams({ match, view: moments ? 'moments' : 'shots' })
          if (initialPlayer) params.set('player', initialPlayer)
          if (goal) params.set('rank', goal)
          start(() => {
            select(entries.find((entry) => entry.id === match) ?? current)
            router.push('/scouting/shot-explorer?' + params)
          })
        }}
      />
    </>
  )
  if (pending) {
    return (
      <>
        {heading}
        <ShotPlaceholders />
      </>
    )
  }
  return (
    <>
      {heading}
      <div className={s.content} data-shift={shift === mode ? mode : undefined}>
        {!available && (
          <p role="status">Shot data only on this device. The recording is unavailable locally.</p>
        )}

        <div className={s.tools}>
          <div className={s.switcher} role="group" aria-label="Library view" data-view={mode}>
            <span {...button} className={'ui-btn ' + s.indicator} data-variant="primary" aria-hidden="true" />
            {(['shots', 'moments'] as const).map((id) => {
              const active = id === mode
              return (
                <button
                  key={id}
                  {...button}
                  data-variant={active ? 'primary' : 'ghost'}
                  aria-pressed={active}
                  onClick={() => {
                    if (!active) switchView(id)
                  }}
                >
                  <span className={s.modeIcon} aria-hidden="true">
                    <Icon id={id === 'shots' ? 'odds' : 'film'} />
                    {active && (
                      <svg className={s.gear} viewBox="0 0 24 24" fill="none" strokeWidth="2">
                        <circle cx="12" cy="12" r="7.5" strokeWidth="3" />
                        <circle cx="12" cy="12" r="2" />
                        <path
                          strokeWidth="3"
                          d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3"
                        />
                      </svg>
                    )}
                  </span>
                  {id === 'shots' ? 'Shots' : 'Moments'}
                </button>
              )
            })}
          </div>
          {moments ? (
            <>
            <button {...button} className={'ui-btn ' + s.rankToggle} aria-pressed={!!goal}
              data-variant={goal ? 'primary' : 'ghost'} onClick={() => rankBy(goal ? null : 'overall')}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <rect x="1" y="8" width="3.5" height="6" rx="1"/><rect x="6" y="2" width="3.5" height="12" rx="1"/>
                <rect x="11" y="5" width="3.5" height="9" rx="1"/>
              </svg>
              Rank for Reels
            </button>
            <div className={s.lengths} role="group" aria-label="Rally duration">
              <span>Duration</span>
              {lengths.map((value) => (
                <button
                  key={value}
                  {...button}
                  data-variant={value === length ? 'primary' : 'ghost'}
                  aria-pressed={value === length}
                  onClick={() => {
                    setLength(value)
                    setLimit(24)
                  }}
                >
                  {value}
                </button>
              ))}
            </div>
            </>
          ) : (
            <div className={s.shotTools}>
              <ShotFilters filters={filters} clips={clips} players={current.players} update={update} />
            </div>
          )}
        </div>
        <div key={mode} className={s.library}>
          {browse ? (
            <>
              {moments && feature && (
                <section className={s.shelf}>
                  <header>
                    <h2>
                      Match highlights <small>{highlights.length}</small>
                    </h2>
                    {create && (
                      <button
                        className="ui-btn"
                        data-variant="primary"
                        data-size="sm"
                        onClick={() => create(feature, 'Full rally')}
                      >
                        Create reel
                      </button>
                    )}
                    <button {...button} onClick={() => open(highlights, featured, true)}>
                      ▶ Play all
                    </button>
                    {highlights.length > 1 &&
                      [-1, 1].map((dir) => (
                        <button
                          {...button}
                          key={dir}
                          aria-label={dir === 1 ? 'Next highlight' : 'Previous highlight'}
                          onClick={() => step(dir)}
                        >
                          {dir === 1 ? '›' : '‹'}
                        </button>
                      ))}
                  </header>
                  <HighlightDeck index={featured} total={highlights.length} step={step}>
                    {[-1, 0, 1].map((offset) => {
                      const i = (featured + offset + highlights.length) % highlights.length,
                        c = highlights[i]
                      if (offset && highlights.length < 3) return null
                      return (
                        <article key={c.key} data-position={offset}>
                          <button
                            {...button}
                            className={'ui-btn ' + s.hero}
                            onClick={(e) =>
                              offset ? setFeatured(i) : open(highlights, i, false, e.currentTarget)
                            }
                          >
                            {still(c, true)}
                            <span className={s.tag}>
                              Set {c.point.set} · P{c.point.number} · {runtime(c)}
                            </span>
                            <span className={s.heroTitle}>
                              <b>▶</b>
                              <span>
                                {covers.get(c.point.number) ?? title(c)}
                                <small>
                                  {c.name} · {rallyLength(c)}
                                </small>
                              </span>
                            </span>
                          </button>
                        </article>
                      )
                    })}
                  </HighlightDeck>
                </section>
              )}
              {moments ? (
                (Object.keys(groups) as (keyof typeof groups)[]).map((name) =>
                  shelf(name, groups[name], () => showMoments(name)),
                )
              ) : (
                <>
                  {shotShelf('Unforced errors', { outcome: 'unforced' })}
                  {shotShelf('Smash winners', { shot: 'smash', outcome: 'winner' })}
                  {shotShelf('Volley winners', { shot: 'volley', outcome: 'winner' })}
                  {shotShelf('Returns', { shot: 'return' })}
                  <button {...button} onClick={() => setShowAll(true)}>
                    Browse all {count(clips.length)} shots
                  </button>
                </>
              )}
            </>
          ) : (
            <section className={s.shelf}>
              <header>
                <h2 aria-live="polite">
                  {goal ? (category ?? 'Top Reel picks') : moments ? (category ?? 'Rallies') : 'Results'} <small>{count(results.length)}</small>
                </h2>
                {!!results.length && (
                  <button {...button} onClick={() => open(results, 0, true)}>
                    ▶ Play all
                  </button>
                )}
                {moments ? (
                  <button {...button} onClick={() => { if (goal) rankBy(null); showMoments(null) }}>
                    Back to moments
                  </button>
                ) : (
                  (showAll || filters.query) && (
                    <button {...button} onClick={() => update({ query: '' })}>
                      {showAll ? 'Back to shots' : 'Clear search'}
                    </button>
                  )
                )}
              </header>
              {goal && <div className={s.rankPanel}>
                <div role="group" aria-label="Engagement goal">
                  {(Object.keys(goals) as Goal[]).map(id => (
                    <button key={id} type="button" aria-pressed={goal === id} onClick={() => rankBy(id)}>
                      {goals[id]}
                    </button>
                  ))}
                </div>
                <span aria-live="polite">
                  {goal === 'comments' ? 'Pressure points and close decisions viewers can debate.' :
                    goal === 'replays' ? 'Quick exchanges, recoveries and unusual winners.' :
                    'Close scores, recoveries and standout finishes.'}
                </span>
                <details>
                  <summary>How picks are ranked</summary>
                  <p>These are estimates from this match’s shot log. Ranking uses the match log only.
                    Longer exchanges earn credit up to 21 shots. Short rallies with a clear finish get a boost.
                    Incomplete sequences and uncertain results move down the list. Ties follow match order.</p>
                </details>
              </div>}
              {!results.length && (
                <p className={s.empty}>
                  {moments ? 'No rallies match this duration.' : 'No shots match these filters.'}
                </p>
              )}
              <div className={s.grid} data-ranked={!!goal}>{results.slice(0, limit).map((c, i) => tile(c, i, results))}</div>
              {limit < results.length && (
                <button className="ui-btn" onClick={() => setLimit(limit + 24)}>
                  Show more {moments ? 'rallies' : 'shots'}
                </button>
              )}
            </section>
          )}
        </div>
      </div>
      {editor && (
        <ReelEditor
          key={[editor.clip.key, editor.question, editor.mode].join(':')}
          rallies={rallies}
          next={selection => {
            if (params.has('quiz')) {
              const url = new URL(window.location.href)
              url.searchParams.set('quiz', String(selection.clip.point.number))
              url.searchParams.set('question', selection.question ?? 'shot')
              url.searchParams.set('lang', selection.quizLanguage ?? 'en')
              window.history.replaceState(null, '', url)
            }
            setEditor(selection)
          }}
          {...editor}
          entry={current}
          video={video}
          close={() => {
            setEditor(null)
            if (params.has('quiz')) {
              const url = new URL(window.location.href)
              url.searchParams.delete('quiz')
              url.searchParams.delete('question')
              url.searchParams.delete('lang')
              window.history.replaceState(null, '', url)
            }
          }}
        />
      )}
      {viewer && (
        <Viewer
          {...viewer}
          canReview={canReview}
          create={create}
          entry={current}
          all={byKey}
          video={available ? video : ''}
          report={report}
          close={() => setViewer(null)}
        />
      )}
    </>
  )
}
