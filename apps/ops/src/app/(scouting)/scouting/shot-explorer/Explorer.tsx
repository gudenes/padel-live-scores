'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from 'react'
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
import type { Selection } from './ReelEditor'
const ReelEditor = dynamic(() => import('./ReelEditor'), { ssr: false })
import s from './explorer.module.css'

type Props = {
  user: string
  entries: Entry[]
  current: Entry
  points: Point[]
  initialPlayer: string
  canCreate: boolean
  frames: boolean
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
}: {
  name: string
  items: Clip[]
  render: (c: Clip, index: number) => React.ReactNode
  play: () => void
  expand: () => void
}) {
  if (!items.length) return null
  return (
    <section className={s.shelf}>
      <header>
        <h2>
          {name} <small>{count(items.length)}</small>
        </h2>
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
  user,
  entries,
  current,
  points,
  initialPlayer,
  canCreate,
  frames,
  picks,
  available,
}: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [selection, select] = useOptimistic(current)
  const [filters, setFilters] = useState({ ...emptyFilters, player: initialPlayer })
  const [showReel, setShowReel] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [limit, setLimit] = useState(24)
  const [saved, setSaved] = useState<string[]>([])
  const [temporary, setTemporary] = useState(false)
  const [editor, setEditor] = useState<Selection | null>(null)
  const create = canCreate ? (clip: Clip, mode: string) => setEditor({ clip, mode }) : undefined
  const [viewer, setViewer] = useState<PlayerSelection | null>(null)
  const storage = ['shot-reel', user, current.video, current.revision].join(':')
  const clips = useMemo(() => flatten(points, current.players), [points, current])
  const byKey = useMemo(() => new Map(clips.map((c) => [c.key, c])), [clips])
  useEffect(() => {
    const restore = () => {
      try {
        const raw = JSON.parse(localStorage.getItem(storage) ?? '[]')
        if (Array.isArray(raw)) setSaved([...new Set<string>(raw.filter((key) => byKey.has(key)))])
      } catch {
        setTemporary(true)
      }
    }
    const id = requestAnimationFrame(restore)
    function sync(e: StorageEvent) {
      if (e.key === storage) restore()
    }
    window.addEventListener('storage', sync)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('storage', sync)
    }
  }, [storage, byKey])
  function save(keys: string[]) {
    setSaved(keys)
    try {
      localStorage.setItem(storage, JSON.stringify(keys))
    } catch {
      setTemporary(true)
    }
  }
  function toggle(c: Clip) {
    save(saved.includes(c.key) ? saved.filter((k) => k !== c.key) : [...saved, c.key])
  }
  function move(key: string, dir: number) {
    const result = [...saved],
      from = result.indexOf(key)
    result.splice(from, 1)
    result.splice(from + dir, 0, key)
    save(result)
  }
  const update = (patch: Partial<typeof filters>) => {
    setShowAll(false)
    setFilters({ ...filters, ...patch })
    setLimit(24)
    setShowReel(false)
  }
  const results = showReel
    ? saved.flatMap((k) => byKey.get(k) ?? [])
    : filterShots(clips, current.players, filters)
  const browse = !showAll && !showReel && !Object.values(filters).some(Boolean)
  const winners = clips.filter((c) => c.outcome === 'winner')
  const covers = new Map(picks.map((p) => [p.number, p.title]))
  const curated = picks.flatMap(
    (p) => clips.find((c) => c.point.number === p.number && c.outcome !== 'live') ?? [],
  )
  const highlights = curated.length
    ? curated
    : [...winners].sort((a, b) => b.point.items.length - a.point.items.length).slice(0, 7)
  function open(list: Clip[], index = 0, auto = false, trigger?: HTMLButtonElement) {
    const source = trigger?.querySelector<HTMLElement>('.' + s.still) ?? undefined
    const poster = source?.querySelector('img')?.currentSrc
    setViewer({ list, index, auto, source, poster })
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
        (hero && covers.has(c.point.number) ? 'cover' : c.index)
      : undefined
  function still(c: Clip, hero = false) {
    const src = poster(c, hero)
    return <Still key={src} src={src} label={labels[c.shot] ?? c.shot} hero={hero} />
  }
  function saveButton(c: Clip) {
    const added = saved.includes(c.key)
    return (
      <button
        {...button}
        className={'ui-btn ' + s.add}
        aria-label={
          (added ? 'Remove from' : 'Add to') + ' my reel · P' + c.point.number + ' shot ' + (c.index + 1)
        }
        aria-pressed={added}
        onClick={() => toggle(c)}
      >
        {added ? '✓' : '+'}
      </button>
    )
  }
  function tile(c: Clip, index: number, list: Clip[]) {
    return (
      <article className={s.card} key={c.key}>
        <button
          {...button}
          className={'ui-btn ' + s.tile}
          onClick={(e) => open(list, index, false, e.currentTarget)}
        >
          <span className={s.image}>
            {still(c)}
            <span className={s.play}>▶</span>
            <span className={s.caption}>
              S{c.point.set} · P{c.point.number}
              <span>Shot {c.index + 1}</span>
            </span>
          </span>
          <strong>{title(c)}</strong>
          <small>{[c.side, c.style, outcomes[c.outcome]].filter(Boolean).join(' · ')}</small>
        </button>
        {saveButton(c)}
        {showReel && (
          <div className={s.move}>
            <button {...button} disabled={!index} aria-label="Move earlier" onClick={() => move(c.key, -1)}>
              ←
            </button>
            {index + 1}
            <button
              {...button}
              disabled={index === list.length - 1}
              aria-label="Move later"
              onClick={() => move(c.key, 1)}
            >
              →
            </button>
          </div>
        )}
      </article>
    )
  }
  function shelf(name: string, patch: Partial<typeof filters>) {
    const items = clips.filter(
      (c) => (!patch.outcome || c.outcome === patch.outcome) && (!patch.shot || c.shot === patch.shot),
    )
    return (
      <Shelf
        name={name}
        items={items}
        render={(c, i) => tile(c, i, items)}
        play={() => open(items, 0, true)}
        expand={() => update(patch)}
      />
    )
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
            <Link {...button} href={'/scouting/shot-explorer?match=' + current.id}>
              All matches
            </Link>
          )}
          <Link {...button} prefetch={false} href={report}>
            Match report ↗
          </Link>
          <button
            className="ui-btn"
            data-variant={showReel ? 'primary' : 'ghost'}
            aria-pressed={showReel}
            onClick={() => {
              setShowReel(!showReel)
              setLimit(24)
            }}
          >
            {showReel ? 'Back to shots' : 'My reel · ' + saved.length}
          </button>
        </div>
      </div>
      <MatchSelector
        entries={entries}
        current={selection}
        pending={pending}
        choose={(match) => {
          const params = new URLSearchParams({ match })
          if (initialPlayer) params.set('player', initialPlayer)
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
      <div className={s.content}>
        {!available && (
          <p role="status">Shot data only on this device. The recording is unavailable locally.</p>
        )}

        {temporary && <p role="status">Your reel is available for this visit only.</p>}
        {!showReel && (
          <ShotFilters filters={filters} clips={clips} players={current.players} update={update} />
        )}
        {browse ? (
          <>
            {feature && (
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
                            Set {c.point.set} · P{c.point.number}
                          </span>
                          <span className={s.heroTitle}>
                            <b>▶</b>
                            <span>
                              {covers.get(c.point.number) ?? title(c)}
                              <small>
                                {c.name} · {c.point.items.length} shots
                              </small>
                            </span>
                          </span>
                        </button>
                        {!offset && saveButton(c)}
                      </article>
                    )
                  })}
                </HighlightDeck>
              </section>
            )}
            {shelf('Unforced errors', { outcome: 'unforced' })}
            {shelf('Smash winners', { shot: 'smash', outcome: 'winner' })}
            {shelf('Volley winners', { shot: 'volley', outcome: 'winner' })}
            {shelf('Returns', { shot: 'return' })}
            <button {...button} onClick={() => setShowAll(true)}>
              Browse all {count(clips.length)} shots
            </button>
          </>
        ) : (
          <section className={s.shelf}>
            <header>
              <h2 aria-live="polite">
                {showReel ? 'My reel' : 'Results'} <small>{count(results.length)}</small>
              </h2>
              {!!results.length && (
                <button {...button} onClick={() => open(results, 0, true)}>
                  ▶ Play all
                </button>
              )}
              {!showReel && (showAll || filters.query) && (
                <button {...button} onClick={() => update({ query: '' })}>
                  {showAll ? 'Back to highlights' : 'Clear search'}
                </button>
              )}
            </header>
            {showReel && <p>Saved on this browser for this match and report revision.</p>}
            {!results.length && (
              <p className={s.empty}>
                {showReel ? 'Use + on a shot to add it to this reel.' : 'No shots match these filters.'}
              </p>
            )}
            <div className={s.grid}>{results.slice(0, limit).map((c, i) => tile(c, i, results))}</div>
            {limit < results.length && (
              <button className="ui-btn" onClick={() => setLimit(limit + 24)}>
                Show more shots
              </button>
            )}
          </section>
        )}
      </div>
      {editor && <ReelEditor {...editor} entry={current} video={video} close={() => setEditor(null)} />}
      {viewer && (
        <Viewer
          {...viewer}
          create={create}
          all={byKey}
          saved={saved}
          save={toggle}
          video={available ? video : ''}
          report={report}
          close={() => setViewer(null)}
        />
      )}
    </>
  )
}
