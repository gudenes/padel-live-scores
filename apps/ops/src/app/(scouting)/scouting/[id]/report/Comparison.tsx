'use client'
import { useState, useRef } from 'react'
import Link from 'next/link'
import type { Comparison } from '@/lib/lab-vision/ultra/comparison'
import { Button, Pill } from '@/components/ui'
import layout from './report.module.css'
import css from './comparison.module.css'

type Preview = {
  digest: string
  freeze: string
  points: number
  contacts: number
  revision: number
  names: string[]
  sets: { a: number; b: number }[]
}
function Upload({ id }: { id: string }) {
  const [preview, setPreview] = useState<Preview>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  async function submit() {
    const f = file.current?.files?.[0]
    if (!f || f.size > 2000000) {
      setError('Select a comparison JSON file under 2 MB.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const action = preview ? 'publish-comparison' : 'preview-comparison'
      const response = await fetch('/api/internal/lab-vision/ultra/' + id + '?action=' + action, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(preview ? { 'X-Ultra-Digest': preview.digest } : {}),
        },
        body: JSON.stringify({ snapshot: await f.text() }),
      })
      const data = await response.json()
      if (!response.ok) {
        setPreview(undefined)
        setError(data.error || 'Unable to verify this file.')
        return
      }
      if (data.matchId !== id || data.saved !== !!preview || (preview && data.digest !== preview.digest))
        throw Error()
      if (data.saved) window.location.reload()
      else setPreview(data)
    } catch {
      setPreview(undefined)
      setError('Verification unavailable. Reload the report to check its status before trying again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className={css.box}>
      <h2>Import a reviewed comparison</h2>
      <p>
        Only people with report access can view this version. The original scout and player totals stay
        unchanged.
      </p>
      <input
        type="file"
        aria-label="Comparison JSON"
        accept=".json"
        ref={file}
        disabled={busy}
        onChange={() => {
          setPreview(undefined)
          setError('')
        }}
      />
      {preview && (
        <>
          <h3>{preview.names.join(' · ')}</h3>
          <p>
            {preview.sets.map((s) => s.a + '–' + s.b).join('  ·  ')} · {preview.points} points ·{' '}
            {preview.contacts} contacts · manual revision {preview.revision}
          </p>
          <small>Freeze {preview.freeze}</small>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <p>
        <Button variant="primary" disabled={busy} onClick={submit}>
          {busy ? 'Verifying…' : preview ? 'Publish comparison' : 'Preview comparison'}
        </Button>
      </p>
    </section>
  )
}
const fields: Record<string, string> = {
  winner: 'Winning pair',
  outcome: 'Ending',
  player: 'Last player',
  shot: 'Final shot',
  family: 'Shot family',
  side: 'Final side',
  count: 'Hit count',
  smashes: 'Smash attempts',
  smashPlayers: 'Smash players',
  smashType: 'Finishing smash',
  assist: 'Assist',
  creator: 'Pressure creator',
  server: 'Server',
  firstFault: 'First fault',
  servePlacement: 'Serve direction',
  serveDepth: 'Serve depth',
  returnSide: 'Return side',
  returnType: 'Return flight',
  returnTechnique: 'Return technique',
  returnDirection: 'Return direction',
  returnDepth: 'Return depth',
  returnGlass: 'Return glass',
  switches: 'Switches',
}
function show(v?: string | null) {
  return v?.replaceAll('_', ' ') || '—'
}
function pct(s: number, b: number) {
  return b ? ((s * 100) / b).toFixed(1) + '%' : '—'
}
function View({ r }: { r: Comparison }) {
  const [filter, choose] = useState('ending'),
    [i, pick] = useState(0),
    [search, set] = useState('')
  const points = r.points.filter(
    (p) =>
      (!search || [p.ultra.point, p.manual.point].includes(search)) &&
      (filter === 'all' ||
        (filter === 'ending'
          ? /outcome|player|shot|winner/.test(p.differences)
          : filter === 'different'
            ? p.differences
            : filter === 'credit'
              ? /assist|creator/.test(p.differences)
              : p.differences.includes(filter))),
  )
  const p = points[i],
    v = useRef<HTMLVideoElement>(null)
  const start = Number(p?.ultra.start || p?.manual.start || 0),
    end = Number(p?.ultra.end || p?.manual.end || 0)
  const url = '/api/internal/match-video/' + r.matchId + '/playback?kind=canonical&video=' + r.videoId
  function seek(t: number) {
    const a = v.current
    if (a) {
      a.currentTime = Math.max(t, 0)
      void a.play().catch(() => {})
    }
  }
  const primary = r.points.filter((p) => p.status === 'Comparable')
  const total = r.points.filter((p) => p.ultra.point).length
  return (
    <>
      <section className={css.box}>
        <Pill tone="lime">Blind comparison</Pill>
        <h2>
          {r.players
            .slice(0, 2)
            .map((p) => p.name)
            .join(' / ')}{' '}
          vs{' '}
          {r.players
            .slice(2)
            .map((p) => p.name)
            .join(' / ')}
        </h2>
        <p>
          {r.sets.map((s) => s.a + '–' + s.b).join('  ·  ')} &nbsp; {total} points ·{' '}
          {r.contacts.toLocaleString('en')} hits · manual revision {r.revision}
        </p>
        <div className={css.kpis}>
          {['winner', 'outcome', 'player', 'shot', 'family', 'count'].map((k) => {
            const m = r.metrics.find((z) => z.field === k)!
            return (
              <div key={k}>
                {fields[k]}
                <strong>{pct(+m.same, +m.both)}</strong>
                {m.same} / {m.both}
              </div>
            )
          })}
        </div>
        <p>
          Agreement across {primary.length} time-matched points. Each rate uses only comparable calls. The
          manual scout is a fallible reference. This comparison leaves official statistics unchanged.
        </p>
        <details>
          <summary>Outcome matrix and independent video checks</summary>
          <div className={css.dual}>
            <table>
              <thead>
                <tr>
                  <th>Ultra ↓ / Live →</th>
                  <th>Winner</th>
                  <th>UE</th>
                  <th>FE</th>
                </tr>
              </thead>
              <tbody>
                {['winner', 'unforced', 'forced'].map((k) => (
                  <tr key={k}>
                    <th>{k}</th>
                    {['winner', 'unforced', 'forced'].map((j) => (
                      <td key={j}>
                        {primary.filter((q) => q.ultra.outcome === k && q.manual.outcome === j).length}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <p>Separate blind video sample · comparable calls only</p>
              {r.sample
                .filter((s) =>
                  [
                    'servePlacement',
                    'returnDirection',
                    'returnType',
                    'returnTechnique',
                    'shot',
                    'side',
                    'outcome',
                    'smashCount',
                  ].includes(s.field),
                )
                .map((s) => (
                  <div key={s.group + s.field}>
                    {s.field === 'shot'
                      ? 'Shot per contact'
                      : s.field === 'side'
                        ? 'Hitting side'
                        : s.field === 'smashCount'
                          ? 'Smash count'
                          : fields[s.field]}{' '}
                    · {s.same}/{s.both}
                  </div>
                ))}
            </div>
          </div>
          <small>
            Frozen {r.created} · SHA-256 {r.freeze}
          </small>
        </details>
      </section>
      <section className={css.box}>
        <div className={css.line}>
          <select
            aria-label="Filter comparisons"
            value={filter}
            onChange={(e) => {
              choose(e.target.value)
              pick(0)
            }}
          >
            {Object.entries({
              ending: 'Different endings',
              outcome: 'Winner / UE / FE',
              shot: 'Final shot',
              player: 'Final player',
              smash: 'Smashes',
              credit: 'Assist or creator',
              switches: 'Switches',
              count: 'Hit count',
              unmatched: 'Unmatched',
              different: 'All differences',
              all: 'All points',
            }).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
          <input
            aria-label="Point number"
            placeholder="Point number"
            value={search}
            inputMode="numeric"
            onChange={(e) => {
              set(e.target.value.trim())
              pick(0)
            }}
          />
          <Button size="sm" disabled={!i} onClick={() => pick(i - 1)}>
            Previous
          </Button>
          <strong>
            {p ? i + 1 : 0} / {points.length}
          </strong>
          <Button size="sm" disabled={i + 1 >= points.length} onClick={() => pick(i + 1)}>
            Next
          </Button>
        </div>
        {!p ? (
          <p>No matching calls. Select All points to search the full match.</p>
        ) : (
          <div className={css.dual}>
            <div>
              <video
                key={start}
                ref={v}
                src={url + '#t=' + Math.max(0, start - 1) + ',' + (end + 1)}
                controls
                playsInline
                preload="metadata"
              />
              <div className={css.line}>
                <Button size="sm" onClick={() => seek(start - 1)}>
                  Opening
                </Button>
                <Button size="sm" onClick={() => seek(Math.max(start - 1, end - 6))}>
                  Ending
                </Button>
                <span>{p.status}</span>
              </div>
              <p>{p.evidence}</p>
              {p.hits.length > 0 && (
                <details>
                  <summary>Review {p.hits.length} Ultra hits</summary>
                  {p.hits.map((h, n) => (
                    <div className={css.hit} key={n}>
                      <Button size="sm" variant="ghost" onClick={() => seek(h.t - 0.75)}>
                        #{n + 1} · {r.players[h.player].name}
                      </Button>{' '}
                      {show(h.shot)} · {show(h.side)} {h.flight && ' · ' + h.flight}
                      <small>Screen order · {h.order.map((k) => r.players[k].name).join(' / ')}</small>
                    </div>
                  ))}
                </details>
              )}
            </div>
            <div>
              <table>
                <thead>
                  <tr>
                    <th>Point</th>
                    <th>Ultra #{p.ultra.point || '—'}</th>
                    <th>Live #{p.manual.point || '—'}</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(fields)
                    .filter((k) => p.ultra[k] || p.manual[k])
                    .map((k) => (
                      <tr
                        key={k}
                        className={
                          p.ultra[k] && p.manual[k] && p.ultra[k] !== p.manual[k] ? css.diff : undefined
                        }
                      >
                        <th>{fields[k]}</th>
                        <td>{show(p.ultra[k])}</td>
                        <td>{show(p.manual[k])}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <small>
                UE = unforced error · FE = forced error · A dash indicates missing or inapplicable data.
              </small>
            </div>
          </div>
        )}
      </section>
    </>
  )
}
export default function ComparisonPage({
  id,
  data,
  operator,
}: {
  id: string
  data: Comparison | null | undefined
  operator: boolean
}) {
  return (
    <main className={layout.page}>
      <header className={layout.header}>
        <div>
          <Link href={'/scouting/' + id + '/report'}>← Original scout</Link>
          <h1>LabVision Ultra 1.4</h1>
        </div>
      </header>
      {data ? (
        <View r={data} />
      ) : data === null && operator ? (
        <Upload id={id} />
      ) : (
        <p>
          {data === null
            ? 'No published comparison.'
            : 'Comparison temporarily unavailable. Try again later.'}
        </p>
      )}
    </main>
  )
}
