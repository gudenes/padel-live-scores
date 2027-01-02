import { useUsage } from '@/components/analytics/AdminAnalytics'
import { Avatar } from '@/components/scouting/ProfileAvatar'
import type { MetricKey } from '@/lib/scouting/intelligence/player-metrics'
import type { PlayerExamples } from './player-examples'
import { useEffect, useRef, useState } from 'react'
import type { Catalog } from './catalog'
import { PlayExample } from './PlayExample'
import { CaptureNumber } from './CaptureCard'
import type { Capture } from './capture-totals'
import css from './home.module.css'

const scopes = ['All', 'Player', 'Match & pair'] as const
export function MetricLibrary({ groups, capture }: { groups: Catalog; capture?: Capture | null }) {
  const usage = useUsage()
  const ref = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const lesson = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [opened, setOpened] = useState<string[]>(['Attack'])
  const [collapsedResults, setCollapsedResults] = useState<string[]>([])
  const [warm, setWarm] = useState(0)
  const requestedAt = useRef(0)
  const warmUp = () => {
    if (Date.now() - requestedAt.current < 300000) return
    requestedAt.current = Date.now()
    setWarm(requestedAt.current)
  }
  const [examples, setExamples] = useState<PlayerExamples | null>()
  const [player, setPlayer] = useState(0)
  useEffect(() => {
    if (!warm) return
    const controller = new AbortController()
    fetch('/scouting/home/examples', { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error('Player examples unavailable')
        return r.json()
      })
      .then((data) => {
        if (controller.signal.aborted) return
        if (!data.players?.length) requestedAt.current = 0
        setExamples(data.players?.length ? data : null)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          requestedAt.current = 0
          setExamples(null)
        }
      })
    return () => controller.abort()
  }, [warm])

  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<(typeof scopes)[number]>('All')
  const [key, setKey] = useState('M05')
  const total = groups.reduce((sum, g) => sum + g.items.length, 0)
  const filtered = groups
    .filter((g) => scope === 'All' || scope === g.scope)
    .map((g) => ({
      ...g,
      items: g.items.filter((m) =>
        (g.name + ' ' + m.name + ' ' + m.key).toLowerCase().includes(query.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.items.length)
  const matches = filtered.flatMap((g) => g.items.map((m) => ({ ...m, scope: g.scope, group: g.name })))
  const pos = Math.max(
    matches.findIndex((m) => m.key === key),
    0,
  )
  const metric = matches[pos]

  const searching = !!query.trim()
  const expanded = (group: string) => (searching ? !collapsedResults.includes(group) : opened.includes(group))
  function toggleGroup(group: string) {
    const update = searching ? setCollapsedResults : setOpened
    update((old) => (old.includes(group) ? old.filter((name) => name !== group) : [...old, group]))
  }
  function selectNext() {
    const next = matches[(pos + 1) % matches.length]
    if (!expanded(next.group)) toggleGroup(next.group)
    usage?.('library', next.group)
    setKey(next.key)
  }
  const activeKey = metric?.key
  useEffect(() => {
    if (!ready || !activeKey) return
    if (lesson.current) lesson.current.scrollTop = 0
    const node = list.current
    const reveal = () => {
      const active = node?.querySelector<HTMLElement>('[aria-pressed=true]')
      if (!node || !active || active.closest('[inert]')) return
      const box = node.getBoundingClientRect(),
        selected = active.getBoundingClientRect()
      const offset =
        selected.bottom > box.bottom ? selected.bottom - box.bottom : Math.min(0, selected.top - box.top)
      if (offset)
        node.scrollBy?.({
          top: offset,
          behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
    }
    const timer = window.setTimeout(reveal, 230)
    return () => window.clearTimeout(timer)
  }, [ready, activeKey])
  return (
    <article className={css.metricsCard}>
      <div className={css.metricPair}>
        <div>
          <h2>Metric library</h2>
          <div className={css.metricFace}>
            <div>
              <strong>{total}</strong>
              <span>Across {groups.length} groups</span>
            </div>
            <div className={css.miniBars} aria-hidden>
              {groups.map((g) => (
                <i key={g.name} style={{ height: g.items.length * 2 + 5 + 'px' }} />
              ))}
            </div>
          </div>
        </div>
        {capture !== undefined && (
          <div>
            <h2>Data points / match</h2>
            <CaptureNumber capture={capture} />
          </div>
        )}
      </div>
      <button
        className="ui-btn"
        data-variant="ghost"
        data-size="sm"
        aria-haspopup="dialog"
        aria-label="Explore the metric library"
        onPointerEnter={warmUp}
        onFocus={warmUp}
        onClick={() => {
          warmUp()
          usage?.('home', 'library_opened')
          setReady(true)
          ref.current?.showModal()
        }}
      >
        Explore metrics <span aria-hidden>→</span>
        {capture?.reports ? (
          <small aria-hidden className={css.dataSource}>
            {capture.tracking?.reports === capture.reports ? 'Pose tracking + scouting' : 'Scouting fields'}
          </small>
        ) : null}
      </button>
      <dialog
        ref={ref}
        className={css.popup + ' ' + css.explorer}
        aria-labelledby="metrics-heading"

        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div>
          <div className={css.dialogHead}>
            <h2 id="metrics-heading">Metric library</h2>
            <span className={css.metricCount}>{total} metrics</span>
            <button
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Close metric library"
              onClick={() => ref.current?.close()}
            >
              ✕
            </button>
          </div>
          {ready && (
            <div className={css.explorerBody}>
              <aside>
                <input
                  className="ui-input"
                  type="search"
                  aria-label="Find a metric"
                  value={query}
                  placeholder="Find a metric or group…"
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setCollapsedResults([])
                    if (!e.target.value.trim())
                      setOpened(
                        scope !== 'All'
                          ? [groups.find((group) => group.scope === scope)?.name ?? '']
                          : ['Overview'],
                      )
                    setKey('')
                    if (list.current) list.current.scrollTop = 0
                  }}
                />
                <div className={css.scopes}>
                  {scopes.map((s) => (
                    <button
                      key={s}
                      className="ui-btn"
                      data-size="sm"
                      data-variant={scope === s ? 'primary' : 'ghost'}
                      aria-pressed={scope === s}
                      onClick={() => {
                        setScope(s)
                        setOpened([groups.find((group) => s === 'All' || group.scope === s)?.name ?? ''])
                        setCollapsedResults([])
                        setKey('')
                        if (list.current) list.current.scrollTop = 0
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div className={css.index} ref={list}>
                  {filtered.map((g) => {
                    const shown = expanded(g.name)
                    const id = 'group-' + g.name.replaceAll(' ', '-')
                    return (
                      <section key={g.name} className={css.group} data-selected={metric?.group === g.name}>
                        <button
                          className={'ui-btn ' + css.groupButton}
                          data-size="sm"
                          data-variant="ghost"
                          aria-expanded={shown}
                          aria-label={g.name + ' · ' + g.items.length + ' metrics'}
                          aria-controls={id}
                          onClick={() => toggleGroup(g.name)}
                        >
                          <span aria-hidden className={css.chevron}>
                            ›
                          </span>
                          {g.name}
                          <span className={css.groupSize}>{g.items.length}</span>
                        </button>
                        <div
                          id={id}
                          className={css.fold}
                          data-expanded={shown}
                          inert={!shown}
                          aria-hidden={!shown}
                        >
                          <div>
                            {g.items.map((m) => (
                              <button
                                key={m.key}
                                className="ui-btn"
                                data-size="sm"
                                data-variant="ghost"
                                aria-pressed={metric?.key === m.key}
                                onClick={() => {
                                  usage?.('library', g.name)
                                  setKey(m.key)
                                }}
                              >
                                {m.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      </section>
                    )
                  })}
                </div>
              </aside>
              {metric ? (
                <div className={css.lesson} ref={lesson}>
                  <div className={css.lessonTop}>
                    {metric.scope} · {metric.group}
                    {matches.length > 1 && (
                      <button className="ui-btn" data-variant="ghost" data-size="sm" onClick={selectNext}>
                        Next metric →
                      </button>
                    )}
                  </div>
                  <div className={css.lessonContent} key={metric.key}>
                    <h3>{metric.name}</h3>
                    <p>
                      {metric.key === 'M05'
                        ? 'A finish is a winner or a shot that forces an opponent to make an error.'
                        : metric.help}
                    </p>
                    {metric.pending && (
                      <div className={css.pending}>Pending validation · Limited tracking coverage</div>
                    )}
                    <PlayerSample data={examples} metric={metric.key} index={player} choose={setPlayer} />

                    {metric.rule && (
                      <div className={css.rule}>
                        <b>How it’s calculated</b>
                        <p>{metric.rule}</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className={css.lesson}>No metrics found. Try a different group or search term.</div>
              )}
            </div>
          )}
        </div>
      </dialog>
    </article>
  )
}

function PlayerSample({
  data,
  index,
  metric,
  choose,
}: {
  data?: PlayerExamples | null
  index: number
  metric: MetricKey
  choose: (i: number) => void
}) {
  if (!data)
    return (
      <p className={css.sampleStatus} data-loading={data === undefined} role="status">
        {data === null
          ? 'Player examples unavailable. Try reopening the library.'
          : 'Loading player examples…'}
      </p>
    )
  const selected = data.players[index] ?? data.players[0]
  const sample = selected.values[metric]
  const mix = sample?.mix
  const play = sample && selected.plays?.[metric]
  return (
    <>
      <section className={css.realSample} aria-label="Player examples">
        <header>
          <b>{metric === 'rank' ? 'Current rankings' : data.year + ' season · Official matches'}</b>
          <span>Player examples</span>
        </header>
        <div className={css.photoTabs}>
          {data.players.map(({ person }, i) => (
            <button
              type="button"
              className="ui-btn"
              data-variant="ghost"
              key={person.id}
              aria-label={person.name}
              aria-pressed={selected.person.id === person.id}
              data-category={person.category}
              onClick={() => choose(i)}
            >
              <Avatar p={person} />
              <span>{person.name.split(' ').at(-1)}</span>
            </button>
          ))}
        </div>
        <div className={css.realResult} aria-live="polite" key={selected.person.id}>
          <div>
            <b>{selected.person.name}</b>
            <p>{sample?.context ?? 'No eligible sample for this metric'}</p>
            {sample?.calc && <small>{sample.calc}</small>}
          </div>
          <strong>{sample?.value ?? '—'}</strong>
        </div>
        {mix && (
          <div className={css.finishMix} aria-label="Season breakdown" role="group">
            <div aria-hidden>
              <i style={{ flex: mix.a }} />
              <i style={{ flex: mix.b }} />
            </div>
            <span>
              <b>{mix.a.toLocaleString('en-US')}</b> {mix.left}
            </span>
            <span>
              <b>{mix.b.toLocaleString('en-US')}</b> {mix.right}
            </span>
          </div>
        )}
      </section>
      {play && (
        <PlayExample
          key={selected.person.id + '-' + metric}
          play={play}
          metric={metric}
          portraits={data.portraits}
        />
      )}
      {metric === 'form' && selected.recent?.length > 0 && (
        <div className={css.formLine} aria-label="Recent results, newest on the right" role="group">
          {selected.recent.map((win, i) => (
            <b key={i} data-win={win}>
              {win ? 'W' : 'L'}
            </b>
          ))}
          <span>Latest →</span>
        </div>
      )}
      {sample && !play && metric !== 'rank' && metric !== 'form' && (
        <p className={css.sampleStatus}>No verified example for {selected.person.name} in this season.</p>
      )}
    </>
  )
}
