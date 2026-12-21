'use client'
import { useState, useEffect } from 'react'
import {
  type Entry,
  type Clip,
  type Details,
  type Review,
  shots,
  phases,
  grades,
  states,
  measures,
  mediaUrl,
  change,
  corrections,
  emptyPose,
} from '@/lib/shot-library'
import { ShotFilm } from './ShotFilm'
import { api, request, Button, Select, Modal } from './controls'

type EditProps = {
  entry: Entry
  initial: number
  close: () => void
  saved: (entry: Entry) => void
}
export function ShotEditor({ entry, initial, close, saved }: EditProps) {
  const [details, setDetails] = useState<Details>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [c, set] = useState(entry.evidence),
    [r, setReview] = useState(entry.review),
    [phase, mark] = useState(initial)
  const [advanced, expand] = useState(false),
    [file, attach] = useState<File>()
  const dirty = c !== entry.evidence || r !== entry.review
  const dismiss = () => {
    if (!dirty || window.confirm('Discard unsaved changes?')) close()
  }
  useEffect(() => {
    const ctrl = new AbortController()
    request<Details>(api + '?id=' + entry.evidence.id, { signal: ctrl.signal })
      .then((d) => {
        if (d.revision !== entry.revision)
          setError('Clip changed. Close and refresh.')
        else setDetails(d)
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message)
      })
    return () => ctrl.abort()
  }, [entry])
  function edit(fields: Partial<Clip>) {
    set({ ...c, ...fields })
    if (r.status === 'Reviewed') setReview({ ...r, status: 'Pending' })
  }
  function retime(t: number) {
    const times = [...c.times],
      poses = [...c.poses],
      values = [...c.values]
    times[phase] = t
    const orig = details?.original
    if (orig && orig.times[phase] === t) {
      poses[phase] = orig.poses[phase]
      values[phase] = orig.values[phase]
    } else {
      poses[phase] = emptyPose()
      values[phase] = [null, null, null, null]
    }
    edit({ times, poses, values })
  }
  function restore(evidence: Clip, review?: Review) {
    set(evidence)
    setReview({ ...r, ...review, status: 'Pending', notes: '' })
    expand(true)
    setError('')
  }
  async function save() {
    setBusy(true)
    setError('')
    try {
      const edits =
        c === entry.evidence
          ? undefined
          : corrections.parse({
              shot: c.shot,
              hand: c.hand,
              side: c.side,
              view: c.view,
              cue: c.cue,
              proposal: c.proposal,
              times: c.times,
              values: c.values,
            })
      const payload = change.safeParse({
        id: c.id,
        revision: entry.revision,
        review: r,
        edits,
      })
      if (
        !payload.success ||
        ((edits || r.status === 'Reviewed') && r.notes.trim().length < 5)
      )
        throw Error(
          'Choose a grade for reviewed clips and add at least five characters of explanation for any correction or approval.',
        )
      if (r.status === 'Reviewed' && c.scope === 'Hold')
        throw Error('This reference is on hold.')
      saved(
        await request<Entry>(api, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload.data),
        }),
      )
    } catch (e) {
      setError(
        e instanceof Error && e.name !== 'ZodError'
          ? e.message
          : 'Check the labels, limits and phase measurements.',
      )
      setBusy(false)
    }
  }
  async function upload() {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      saved(
        await request<Entry>(
          api + '/media?id=' + c.id + '&revision=' + entry.revision,
          {
            method: 'POST',
            headers: { 'Content-Type': 'video/mp4' },
            body: file,
          },
        ),
      )
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal title={'Review clip · ' + c.id} close={dismiss} busy={busy}>
      <fieldset className="sl-stack" disabled={busy}>
        <div className="sl-edit-pair">
          <ShotFilm entry={{ ...entry, evidence: c }} phase={phase} />
          <div className="sl-stack">
            <p>
              <strong>{c.shot}</strong> · {c.view} · {c.hand} hand · {c.scope}
            </p>
            {c.scope === 'Hold' && (
              <p role="alert">
                Tracking on hold. This clip cannot be approved.
              </p>
            )}
            <label>
              Status
              <Select
                label="Status"
                choices={states}
                value={r.status}
                set={(status) => setReview({ ...r, status })}
              />
            </label>
            <div>Execution grade</div>
            <div className="sl-row">
              {grades.map((grade) => (
                <Button
                  key={grade}
                  data-size="sm"
                  active={r.grade === grade}
                  onClick={() =>
                    setReview({
                      ...r,
                      grade,
                      status: grade === 'Unrated' ? 'Pending' : 'Reviewed',
                    })
                  }
                >
                  {grade}
                </Button>
              ))}
            </div>
            <label>
              Review notes
              <textarea
                className="ui-input"
                value={r.notes}
                rows={3}
                maxLength={1200}
                onChange={(e) => setReview({ ...r, notes: e.target.value })}
                placeholder="Describe the movement and when you saw it."
              />
            </label>
          </div>
        </div>
        <div className="sl-row">
          {phases.map((name, i) => (
            <Button
              key={name}
              data-size="sm"
              active={phase === i}
              onClick={() => mark(i)}
            >
              {name}
            </Button>
          ))}
        </div>
        {!entry.playable && (
          <div className="sl-row">
            <input
              type="file"
              accept="video/mp4"
              aria-label="Video to attach"
              onChange={(e) => attach(e.target.files?.[0])}
            />
            <Button disabled={!file || dirty} onClick={upload}>
              Attach matching MP4
            </Button>
            <small>Save any edits before attaching the exact crop.</small>
          </div>
        )}
        <div className="sl-row">
          <Button active={advanced} onClick={() => expand(!advanced)}>
            Labels & measurements
          </Button>
          {entry.playable && (
            <a href={mediaUrl(c.id, 'video') + '&download=1'}>MP4</a>
          )}
          {entry.bundle && (
            <>
              <a href={mediaUrl(c.id, 'overlay') + '&download=1'}>Overlay</a>
              <a href={mediaUrl(c.id, 'track')}>Original tracking JSON</a>
            </>
          )}
          {c.source !== 'upload' && (
            <a
              target="_blank"
              rel="noreferrer"
              href={
                'https://youtu.be/' + c.source + '?t=' + Math.floor(c.start)
              }
            >
              Source
            </a>
          )}
        </div>
        {advanced && (
          <div className="sl-stack sl-inset">
            <div className="sl-fields">
              <label>
                Shot
                <Select
                  label="Shot"
                  value={c.shot}
                  choices={shots}
                  set={(shot) => edit({ shot })}
                />
              </label>
              <label>
                Camera
                <input
                  className="ui-input"
                  maxLength={50}
                  value={c.view}
                  onChange={(e) => edit({ view: e.target.value })}
                />
              </label>
              <label>
                Hand
                <Select
                  label="Hand"
                  value={c.hand}
                  choices={['left', 'right']}
                  set={(hand) => {
                    if (hand !== c.hand)
                      edit({
                        hand,
                        values: c.values.map((v) => [null, v[1], v[2], null]),
                      })
                  }}
                />
              </label>
              <label>
                Side
                <Select
                  label="Side"
                  value={c.side}
                  choices={['forehand', 'backhand']}
                  set={(side) => edit({ side })}
                />
              </label>
              <label>
                Suggested grade
                <Select
                  label="Suggested grade"
                  value={c.proposal}
                  choices={grades}
                  set={(proposal) => edit({ proposal })}
                />
              </label>
            </div>
            <label>
              Coaching cue
              <textarea
                className="ui-input"
                rows={2}
                maxLength={750}
                value={c.cue}
                onChange={(e) => edit({ cue: e.target.value })}
              />
            </label>
            <h3>{phases[phase]} · source time and 2D measurements</h3>
            <small>
              Changing a time clears that phase’s pose and measurements.
              Changing hands clears wrist and elbow values. Leave uncertain
              measurements blank. T = torso length.
            </small>
            <div className="sl-fields">
              <label>
                Time (s)
                <input
                  className="ui-input"
                  type="number"
                  step="any"
                  min={c.start}
                  max={c.end}
                  value={Number.isFinite(c.times[phase]) ? c.times[phase] : ''}
                  onChange={(e) => retime(e.target.valueAsNumber)}
                />
              </label>
              {measures.map((m, i) => (
                <label key={m}>
                  {m} ({i % 2 ? '°' : 'T'})
                  <input
                    className="ui-input"
                    type="number"
                    step="any"
                    min={i % 2 ? 0 : -10}
                    max={i % 2 ? 180 : 10}
                    value={c.values[phase][i] ?? ''}
                    onChange={(e) => {
                      const values = structuredClone(c.values)
                      values[phase][i] =
                        e.target.value === '' ? null : e.target.valueAsNumber
                      edit({ values })
                    }}
                  />
                </label>
              ))}
            </div>
            <small>
              Clip window {c.start}–{c.end} s. Changes return approved clips to
              Pending until reviewed again.
            </small>
            {details && (
              <details>
                <summary>Original data & revision history</summary>
                <div className="sl-stack">
                  <div className="sl-row">
                    <Button
                      onClick={() => restore(details.original)}
                      data-size="sm"
                    >
                      Restore original labels & measurements
                    </Button>
                    <small>Review the draft before saving.</small>
                  </div>
                  {details.history.map((h) => (
                    <div key={h.revision} className="sl-row">
                      <Button
                        data-size="sm"
                        onClick={() => restore(h.evidence, h.review)}
                      >
                        Load v{h.revision}
                      </Button>
                      <small>
                        {new Date(h.reviewed_at).toLocaleString()} ·{' '}
                        {h.review.status} · {h.review.grade}
                      </small>
                      <p>{h.review.notes}</p>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </fieldset>
      <div className="sl-row sl-bottom">
        {error && <p role="alert">{error}</p>}
        <span className="sl-grow" />
        <Button
          disabled={!details || busy || !dirty}
          data-variant="primary"
          onClick={save}
        >
          {busy ? 'Saving…' : 'Save review'}
        </Button>
      </div>
    </Modal>
  )
}
