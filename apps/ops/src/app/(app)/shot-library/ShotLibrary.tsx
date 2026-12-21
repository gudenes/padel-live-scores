'use client'
import { libraryContact, teachingRoles } from '@/lib/vision-taxonomy'
import { useEffect, useState } from 'react'
import {
  working,
  grades,
  states,
  phases,
  measures,
  mediaUrl,
  type Entry,
} from '@/lib/shot-library'
import { api, request, Button, Select } from './controls'
import { ShotEditor } from './ShotEditor'
import { AddShot } from './AddShot'
import { ShotFilm } from './ShotFilm'
import './library.css'

const active = (e: Entry) => !['Archived', 'Excluded'].includes(e.review.status)
const usable = (e: Entry) =>
  active(e) &&
  e.evidence.scope !== 'Hold' &&
  !working(e) &&
  !(e.analysis?.state === 'Failed' && e.analysis.mode === 'new')
const title = (e: Entry) => libraryContact(e.evidence).label
const same = (e: Entry, b: Entry) =>
  libraryContact(e.evidence).id === libraryContact(b.evidence).id
const role = (e: Entry) => e.evidence.referenceRole ?? 'Unclassified'
const grade = (e: Entry) =>
  e.review.status === 'Reviewed' ? e.review.grade : e.evidence.proposal
const id = (e: Entry) => e.evidence.id
const start = (shot: string) => (['Bandeja', 'Smash'].includes(shot) ? 1 : 2)
function partner(items: Entry[], a: Entry) {
  const choices = items.filter(
    (e) => usable(e) && same(e, a) && id(e) !== id(a),
  )
  function priority(e: Entry) {
    const kind = role(e)
    const preferred =
      role(a) === 'Error'
        ? 'Correction'
        : role(a) === 'Correction'
          ? 'Error'
          : 'Gold reference'
    return (
      (kind === preferred
        ? 20
        : kind === 'Gold reference'
          ? 14
          : kind === 'Correction'
            ? 10
            : kind === 'Error'
              ? -8
              : 0) +
      (e.evidence.view === a.evidence.view ? 5 : 0) +
      (e.evidence.hand === a.evidence.hand ? 2 : 0) +
      (grade(e) === 'Excellent' ? 1 : 0)
    )
  }
  return choices.sort((x, y) => priority(y) - priority(x))[0]
}
function value(n: number | null, k: number) {
  return n === null ? '—' : n.toFixed(k % 2 ? 0 : 2) + (k % 2 ? '°' : ' T')
}
function download(items: Entry[], references = false) {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          references
            ? { schema: 'vision.shots.1', clips: items.map((e) => e.evidence) }
            : { schema: 'vision.review.1', items },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    ),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = references ? 'vision-references.json' : 'vision-reviews.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export default function ShotLibrary() {
  const [items, setItems] = useState<Entry[]>([]),
    [loading, load] = useState(true),
    [error, fail] = useState(''),
    [message, notify] = useState('')
  const [left, setLeft] = useState('EX002'),
    [right, setRight] = useState('EX004')
  const [browse, showBrowse] = useState(false),
    [filter, setFilter] = useState('All shots'),
    [state, setState] = useState('Active'),
    [quality, setQuality] = useState('All grades'),
    [purpose, setPurpose] = useState('All roles'),
    [search, setSearch] = useState('')
  const [phase, setPhase] = useState(2),
    [playing, play] = useState(false),
    [bones, overlay] = useState(true),
    [video, watch] = useState(false),
    [cues, reveal] = useState(false)
  const [add, adding] = useState(false),
    [editing, edit] = useState<Entry>()
  async function refresh() {
    load(true)
    fail('')
    try {
      const data = await request<{ items: Entry[] }>(api)
      setItems(data.items)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      load(false)
    }
  }
  useEffect(() => {
    const ctrl = new AbortController()
    request<{ items: Entry[] }>(api, { signal: ctrl.signal })
      .then((d) => {
        setItems(d.items)
        load(false)
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) {
          fail(e.message)
          load(false)
        }
      })
    return () => ctrl.abort()
  }, [])
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (phase < 4) setPhase(phase + 1)
      else play(false)
    }, 950)
    return () => clearTimeout(timer)
  }, [phase, playing])
  const processing = items.some(working)
  useEffect(() => {
    if (!processing) return
    const ctrl = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const { items: latest } = await request<{ items: Entry[] }>(api, {
          signal: ctrl.signal,
        })
        if (!ctrl.signal.aborted)
          setItems((prev) =>
            prev.map((e) => {
              const next = working(e) && latest.find((x) => id(e) === id(x))
              return next && next.revision >= e.revision ? next : e
            }),
          )
      } catch {
        /* A temporary network error shouldn't interrupt review. */
      }
      if (!ctrl.signal.aborted) timer = setTimeout(poll, 3000)
    }
    timer = setTimeout(poll, 2500)
    return () => {
      ctrl.abort()
      clearTimeout(timer)
    }
  }, [processing])
  async function retry(e: Entry) {
    fail('')
    try {
      saved(
        await request<Entry>(api, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: id(e), revision: e.revision }),
        }),
      )
    } catch (err) {
      fail((err as Error).message)
    }
  }
  function status(e: Entry) {
    const a = e.analysis
    if (!a) return null
    if (working(e))
      return (
        <small role="status">
          {a.state === 'Queued'
            ? a.message || 'Queued for analysis'
            : 'Tracking joints and estimating phases…'}
        </small>
      )
    if (a.state === 'Failed')
      return (
        <div className="sl-row">
          <small>
            {a.message}{' '}
            {a.mode === 'new' ? 'Initial times are placeholders.' : ''}
          </small>
          <Button data-size="sm" onClick={() => retry(e)}>
            Retry analysis
          </Button>
        </div>
      )
    return (
      <small>
        {a.frames} frames ·{' '}
        {e.evidence.scope === 'Hold'
          ? 'Tracking on hold'
          : a.mode === 'attach'
            ? 'Open Review for automatic estimates'
            : e.review.status === 'Reviewed'
              ? 'Tracking complete'
              : 'Verify phase timing in Review'}
        {a.warnings?.length ? ' · ' + a.warnings.join(' · ') : ''}
      </small>
    )
  }
  const first =
    items.find((e) => id(e) === left) ?? items.find(usable) ?? items[0]
  const second =
    first &&
    (items.find(
      (e) =>
        id(e) === right && id(e) !== id(first) && usable(e) && same(e, first),
    ) ??
      partner(items, first))
  const pair = [first, second].filter((e): e is Entry => !!e)
  const shots = [...new Set(items.map(title))].sort()
  const list = items.filter(
    (e) =>
      (filter === 'All shots' || title(e) === filter) &&
      (state === 'All statuses' ||
        (state === 'Active' ? active(e) : e.review.status === state)) &&
      (purpose === 'All roles' || role(e) === purpose) &&
      (quality === 'All grades' || quality === grade(e)) &&
      id(e).toLowerCase().includes(search.trim().toLowerCase()),
  )
  function choose(a: Entry, b?: Entry) {
    setLeft(id(a))
    setRight(b ? id(b) : '')
    setPhase(start(a.evidence.shot))
    play(false)
    watch(false)
    reveal(false)
    showBrowse(false)
    notify('')
  }
  function opened(e: Entry) {
    play(false)
    watch(false)
    reveal(false)
    edit(e)
  }
  function saved(e: Entry) {
    edit(undefined)
    adding(false)
    setItems((prev) =>
      prev.some((v) => id(v) === id(e))
        ? prev.map((v) => (id(v) === id(e) ? e : v))
        : [e, ...prev],
    )
    if (working(e) || !editing || !same(editing, e)) choose(e)
    if (!active(e)) {
      showBrowse(true)
      setState(e.review.status)
      setFilter('All shots')
      setSearch('')
      setQuality('All grades')
      setPurpose('All roles')
    }
    notify(
      working(e)
        ? ''
        : id(e) + ' saved · ' + e.review.status + ' · v' + e.revision,
    )
  }
  function selectShot(shot: string) {
    const group = items.filter((e) => title(e) === shot)
    choose(
      group.find((e) => usable(e) && grade(e) === 'Poor') ??
        group.find(usable) ??
        group[0],
    )
  }
  return (
    <div className="sl">
      <header className="sl-row">
        <h1>Shot library</h1>
        <div className="sl-row sl-tabs">
          <Button
            icon="grid"
            active={browse}
            onClick={() => {
              play(false)
              showBrowse(true)
            }}
          >
            Browse
          </Button>
          <Button
            icon="matrix"
            active={!browse}
            disabled={!first}
            onClick={() => showBrowse(false)}
          >
            Compare
          </Button>
        </div>
        <span className="sl-grow" />
        <Button
          icon="retry"
          aria-label="Reload library"
          data-variant="ghost"
          disabled={loading}
          onClick={() => {
            play(false)
            notify('')
            refresh()
          }}
        />
        <Button
          onClick={() => {
            play(false)
            adding(true)
          }}
          data-variant={browse || !first ? 'primary' : undefined}
        >
          Add clip
        </Button>
        {!browse && first && (
          <Button
            icon="tag"
            data-variant="primary"
            disabled={working(first)}
            onClick={() => opened(first)}
          >
            Review clip A
          </Button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {message && (
        <p className="sl-message" role="status">
          {message}
        </p>
      )}
      {loading && !items.length && <p>Loading references…</p>}
      {!loading && !first && !error && (
        <p>No clips yet. Add a video or import a reference batch.</p>
      )}
      {browse && (
        <>
          <div className="sl-row sl-bar">
            <input
              aria-label="Find clip"
              className="ui-input"
              placeholder="Find clip ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Select
              label="Shot filter"
              value={filter}
              choices={['All shots', ...shots]}
              set={setFilter}
            />
            <Select
              label="Review status filter"
              value={state}
              choices={['Active', 'All statuses', ...states]}
              set={setState}
            />
            <Select
              label="Teaching role filter"
              value={purpose}
              choices={['All roles', ...teachingRoles]}
              set={setPurpose}
            />
            <Select
              label="Grade filter"
              value={quality}
              choices={['All grades', ...grades]}
              set={setQuality}
            />
            <span className="sl-grow" />
            <small>
              {list.length} of {items.length} clips
            </small>
            <Button
              icon="download"
              data-size="sm"
              disabled={!list.length}
              onClick={() => download(list)}
            >
              Export reviews
            </Button>
            <Button
              data-size="sm"
              disabled={!list.length || list.some(working)}
              onClick={() => download(list, true)}
            >
              Export references
            </Button>
          </div>
          <p className="sl-note">
            Teaching roles describe the demonstration. Grade filters use the
            coach grade for reviewed clips and the suggestion for pending clips.
            Exports include the filtered results.
          </p>
          {!list.length && <p>No matching clips.</p>}
          <div className="sl-list">
            {list.map((e) => (
              <article key={id(e)} className="ui-panel">
                {e.bundle ? (
                  <div
                    className="sl-thumb"
                    style={{
                      backgroundImage:
                        'url("' + mediaUrl(id(e), 'poster') + '")',
                    }}
                  />
                ) : e.playable ? (
                  <video
                    preload="metadata"
                    muted
                    playsInline
                    src={mediaUrl(id(e), 'video') + '#t=0.1'}
                  />
                ) : (
                  <p>Missing MP4</p>
                )}
                <div className="sl-stack">
                  <strong>
                    {title(e)} · {id(e)}
                  </strong>
                  <small>
                    {role(e)} · {e.evidence.view} · {e.evidence.scope} ·{' '}
                    {e.review.status}
                    {e.review.status === 'Reviewed'
                      ? ' · ' + e.review.grade
                      : ''}
                  </small>
                  {status(e)}
                  <div className="sl-row">
                    <Button data-size="sm" onClick={() => choose(e)}>
                      Compare
                    </Button>
                    <Button
                      data-size="sm"
                      disabled={working(e)}
                      onClick={() => opened(e)}
                    >
                      Review
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {!browse && first && (
        <>
          <div className="sl-row sl-bar">
            <Select
              label="Shot type"
              value={title(first)}
              choices={shots}
              set={selectShot}
            />
            {second && (
              <small>
                {first.evidence.view === second.evidence.view
                  ? 'Similar angle'
                  : 'Different camera angles'}
              </small>
            )}
            <span className="sl-grow" />
            <Button icon="eye" active={cues} onClick={() => reveal(!cues)}>
              {cues ? 'Hide' : 'Show'} cues
            </Button>
            <Button
              icon="matrix"
              active={bones}
              onClick={() => overlay(!bones)}
            >
              Skeleton
            </Button>
          </div>
          <div className="sl-pair">
            {pair.map((e, i) => {
              const c = e.evidence,
                k = i ? 'B' : 'A'
              const choices = items
                .filter(
                  (x) =>
                    same(x, e) &&
                    ((usable(x) && id(x) !== pair[1 - i]?.evidence.id) ||
                      id(x) === c.id),
                )
                .map(id)
              return (
                <article className="ui-panel sl-card" key={c.id}>
                  <div className="sl-row sl-filmhead">
                    <span className={'sl-letter sl-' + k}>{k}</span>
                    {choices.length > 1 ? (
                      <Select
                        label={'Clip ' + k}
                        value={c.id}
                        choices={choices}
                        set={(v) => {
                          play(false)
                          reveal(false)
                          if (i) setRight(v)
                          else setLeft(v)
                        }}
                      />
                    ) : (
                      <strong>{c.id}</strong>
                    )}
                    <small>{c.view}</small>
                    <span className="sl-grow" />
                    <Button
                      data-size="sm"
                      disabled={working(e)}
                      onClick={() => opened(e)}
                    >
                      Review {k}
                    </Button>
                  </div>
                  <ShotFilm
                    key={String(video) + String(bones) + String(e.bundle)}
                    entry={e}
                    phase={phase}
                    video={video}
                    bones={bones}
                    second={!!i}
                  />
                  {e.analysis && <div className="sl-hint">{status(e)}</div>}
                  {(!usable(e) ||
                    c.scope !== 'Full body' ||
                    (c.source === 'upload' && !e.analysis)) && (
                    <p className="sl-hint">
                      {e.review.status} · {c.scope}
                      {c.source === 'upload' && !e.analysis
                        ? ' · Manual timing and measurements'
                        : ''}
                    </p>
                  )}
                  {cues && (
                    <div className="sl-hint">
                      <strong>
                        {e.review.status === 'Reviewed'
                          ? 'Reviewed'
                          : 'Suggested'}{' '}
                        · {grade(e)}
                      </strong>
                      <p>
                        {role(e)} · {c.hand} hand
                      </p>
                      <p>{c.cue}</p>
                      {e.review.notes && <p>{e.review.notes}</p>}
                    </div>
                  )}
                </article>
              )
            })}
            {!second && (
              <div className="ui-panel sl-stack">
                <p>No second active clip for this shot and side.</p>
                <Button onClick={() => adding(true)}>Add clip</Button>
              </div>
            )}
          </div>
          <div className="sl-row sl-track">
            <Button
              icon="play"
              onClick={() => {
                watch(false)
                if (!playing) setPhase(0)
                play(!playing)
              }}
            >
              {playing ? 'Pause' : 'Phases'}
            </Button>
            <div className="sl-phases">
              {phases.map((p, i) => (
                <Button
                  key={p}
                  active={phase === i}
                  onClick={() => {
                    setPhase(i)
                    play(false)
                    watch(false)
                  }}
                >
                  <span>0{i + 1}</span>
                  {p}
                </Button>
              ))}
            </div>
            <Button
              icon="film"
              active={video}
              onClick={() => {
                play(false)
                watch(!video)
              }}
            >
              {video ? 'Frames' : 'Video'}
            </Button>
            <Button
              disabled={!second}
              onClick={() => {
                if (second) {
                  setLeft(id(second))
                  setRight(id(first))
                }
              }}
            >
              Swap
            </Button>
          </div>
          {video && (
            <p className="sl-note">
              Each recording plays independently. Select a phase to realign the
              frames. Measurements refer to the selected phase. Overlay videos
              show the original tracks when available.
            </p>
          )}
          <section className="ui-panel">
            <div className="sl-row sl-mhead">
              <h2>Measurements</h2>
              <span className="ui-pill" data-tone="neutral">
                {phases[phase]}
              </span>
              <span className="sl-grow" />
              <small>2D estimates</small>
            </div>
            <div className="sl-metrics">
              {[1, 3, 0, 2].map((k) => (
                <div key={k}>
                  <small>{measures[k]}</small>
                  <div className="sl-row">
                    {pair.map((e, i) => (
                      <strong key={id(e)}>
                        <span className={i ? 'sl-B' : 'sl-A'}>
                          {i ? 'B' : 'A'}
                        </span>{' '}
                        {value(e.evidence.values[phase][k], k)}
                      </strong>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
          <div className="sl-note">
            T = torso length. A dash means no reliable value. Strike timing is
            approximate. Open Review to edit labels, timing and measurements.
          </div>
        </>
      )}
      {editing && (
        <ShotEditor
          entry={editing}
          initial={browse ? start(editing.evidence.shot) : phase}
          close={() => edit(undefined)}
          saved={saved}
        />
      )}
      {add && (
        <AddShot
          close={() => adding(false)}
          uploaded={saved}
          imported={(n) => {
            adding(false)
            notify(n + ' references added. Existing IDs were skipped.')
            showBrowse(true)
            setFilter('All shots')
            setState('Active')
            setQuality('All grades')
            setPurpose('All roles')
            setSearch('')
            refresh()
          }}
        />
      )}
    </div>
  )
}
