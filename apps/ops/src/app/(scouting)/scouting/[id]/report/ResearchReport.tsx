'use client'
import { useState, useRef } from 'react'
import Link from 'next/link'
import type { Study, Decision } from '@/lib/lab-vision/ultra/research'
import { Pill, Button } from '@/components/ui'
import layout from './report.module.css'
import css from './comparison.module.css'
import style from './research.module.css'
type Rally = Study['points'][number]
const call = (v: unknown) => (v == null ? '—' : String(v).replaceAll('_', ' '))
const label = (v: string) =>
  v.replace(/[A-Z]/g, (x) => ' ' + x.toLowerCase()).replace(/^./, (x) => x.toUpperCase())
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const wording = { accept: 'Accepted', correct: 'Correction recorded', reopen: 'Reopened' }
const outcomes: Record<string, string> = {
  winner: 'Winner',
  forced: 'Forced error',
  unforced: 'Unforced error',
  double_fault: 'Double fault',
  net_post: 'Net-post violation',
}
function PlayerTable({ data, eligible }: { data: Study; eligible: Rally[] }) {
  const rows = data.players.map((name, i) => {
    const mine = eligible.flatMap((p) => p.hits.filter((h) => h.player === i))
    const last = eligible.filter((p) => p.hits.at(-1)?.player === i)
    const n = (v: string) => last.filter((p) => p.outcome === v).length
    const flights = mine.filter((h) => h.shot !== 'serve' && ['lob', 'low'].includes(String(h.flight)))
    return [
      name,
      mine.length,
      n('winner'),
      n('forced'),
      n('unforced'),
      eligible.filter((p) => p.outcome === 'double_fault' && p.server === i).length,
      eligible.filter((p) => p.assist === i).length,
      eligible.filter((p) => p.creator === i).length,
      mine.filter((h) => h.shot === 'smash').length,
      flights.filter((h) => h.flight === 'lob').length + ' / ' + flights.length,
    ]
  })
  return (
    <div className={style.grid}>
      <table>
        <thead>
          <tr>
            {['Player', 'Hits', 'W', 'FE', 'UE', 'DF', 'Assists', 'FE created', 'Smashes', 'Lob flights'].map(
              (k) => (
                <th key={k}>{k}</th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export default function ResearchReport({ data: d }: { data: Study }) {
  const { s, players } = d
  const [events, setEvents] = useState<Decision[]>(d.events),
    [tag, setTag] = useState(d.tag)
  const last = Object.fromEntries(events.map((x) => [x.point, x])) as Record<number, Decision>
  const open = s.held.filter((n) => !last[n] || last[n].action === 'reopen')
  const [filter, setFilter] = useState(s.held.length ? 'held' : 'all'),
    [num, pick] = useState(open[0] ?? s.held[0] ?? 1)
  const [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const [includeEstimates, setIncludeEstimates] = useState(true)
  const estimates = s.provisional && includeEstimates
  const eligible = d.points.filter((p) => (estimates || !s.held.includes(p.n)) && !d.stoppages.includes(p.n))
  function select(f: string) {
    return d.points.filter(
      (p) =>
        f === 'all' ||
        (f === 'held'
          ? s.held.includes(p.n)
          : f === 'open'
            ? open.includes(p.n)
            : f === 'smash'
              ? p.hits.some((h) => h.shot === 'smash')
              : f === 'lob'
                ? p.hits.some((h) => h.flight === 'lob')
                : p.outcome === f),
    )
  }
  const rows = select(filter),
    p = rows.find((p) => p.n === num) ?? rows[0],
    i = rows.indexOf(p)
  const held = p && s.held.includes(p.n)
  const lastHit = p?.hits.at(-1)
  function change(n: number, f = filter) {
    pick(n)
    setNote('')
    setError('')
    setFilter(f)
  }
  function seek(t: number) {
    const v = video.current
    if (v && p.offset != null) {
      v.currentTime = Math.max(0, t - p.offset - 0.65)
      void v.play().catch(() => setError('Playback failed. Refresh to renew the clip link.'))
    }
  }
  async function decide(action: Decision['action']) {
    if (!held || busy || !d.operator) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/internal/lab-vision/ultra/' + s.id + '?action=review-point', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ digest: s.digest, point: p.n, tag, note, action }),
      })
      const result = await res.json()
      if (!res.ok) {
        setError(result.error || 'Unable to verify this decision. Refresh before retrying.')
        return
      }
      if (result.event?.point !== p.n || result.event.action !== action || !result.tag) throw Error()
      setEvents([...events, result.event])
      setTag(result.tag)
      setNote('')
      if (filter === 'open') change(p.n, 'held')
    } catch {
      setError('Save unconfirmed. Refresh the report to check before trying again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className={layout.page}>
      <header className={layout.header}>
        <div>
          <Link prefetch={false} href="/scouting/ultra">
            ← Ultra reports
          </Link>
          <h1>
            {s.event} · {s.round}
          </h1>
        </div>
        <Link
          className="ui-btn"
          data-variant="secondary"
          data-size="sm"
          href={'/scouting/' + s.id + '/report'}
        >
          Match workspace
        </Link>
      </header>
      <section className={css.box}>
        <div className={css.line}>
          <Pill tone={s.held.length ? 'warn' : 'lime'}>
            {open.length
              ? open.length + ' to review'
              : s.held.length
                ? 'Reviewed · revision pending'
                : 'Complete'}
          </Pill>
          <strong>LabVision Ultra 1.4 · {s.provisional ? 'Provisional research' : 'Video research'}</strong>
        </div>
        <h2>
          {players.slice(0, 2).join(' / ')} vs {players.slice(2).join(' / ')}
        </h2>
        <div className={css.kpis}>
          {[
            ['Score', s.sets.map((g) => g.a + '–' + g.b).join(' · ')],
            ['Points', s.points],
            ['Contacts', s.contacts.toLocaleString('en-US')],
            ['Flagged', s.held.length],
          ].map(([k, v]) => (
            <div key={k}>
              {k}
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        {s.provisional && (
          <>
            <p>
              All points are scored.{' '}
              {d.fullCoverage
                ? 'The full recording was reviewed. Some calls are disputed.'
                : 'Broadcast cuts can hide a serve or part of a rally.'}{' '}
              The suggested calls below may change after review. Smash totals include uncertain overheads when
              flagged points are included.
            </p>
            <label>
              <input
                type="checkbox"
                checked={includeEstimates}
                onChange={(e) => setIncludeEstimates(e.target.checked)}
              />{' '}
              Include provisional calls in this table
            </label>
          </>
        )}
        <p>
          The score covers the whole match. Player totals below use {eligible.length} points
          {estimates
            ? ', including ' + s.held.length + ' flagged points'
            : s.held.length
              ? ' and exclude all ' + s.held.length + ' flagged points'
              : ''}
          {d.stoppages.length ? ' and exclude stoppages at point ' + d.stoppages.join(', ') : ''}. Official
          scouts and player statistics are unchanged.
        </p>
        <PlayerTable data={d} eligible={eligible} />
        <small>
          W = winners · FE = forced errors · UE = unforced errors · DF = double faults · Lob flights include
          returns and use observed non-serve flights as the denominator. No movement tracking is linked.
        </small>
      </section>
      <section className={css.box}>
        <h2>{s.held.length ? 'Points & review' : 'Points & shots'}</h2>
        {s.held.length > 0 && (
          <>
            <p>
              {open.length} open · {s.held.length - open.length} reviewed. Decisions are recorded separately.
              A verified revision is required to change the frozen calls or totals.
            </p>
            <div className={css.line}>
              {s.held.map((n) => (
                <Button
                  key={n}
                  size="sm"
                  disabled={busy}
                  variant={p?.n === n ? 'primary' : 'default'}
                  aria-pressed={p?.n === n}
                  onClick={() => change(n, 'held')}
                >
                  {open.includes(n) ? '#' + n : '✓ ' + n}
                </Button>
              ))}
            </div>
          </>
        )}
        <div className={css.line} style={{ marginTop: 16 }}>
          <select
            aria-label="Filter points"
            value={filter}
            disabled={busy}
            onChange={(e) => change(select(e.target.value)[0]?.n ?? 1, e.target.value)}
          >
            <option value="all">All points</option>
            {!!s.held.length && <option value="held">All flagged</option>}
            {!!open.length && <option value="open">Still open</option>}
            {Object.entries(outcomes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
            <option value="smash">Smash attempts</option>
            <option value="lob">Lob flights</option>
          </select>
          {p && (
            <>
              <Button size="sm" disabled={busy || i <= 0} onClick={() => change(rows[i - 1].n)}>
                Previous
              </Button>
              <select
                aria-label="Point"
                value={p.n}
                disabled={busy}
                onChange={(e) => change(Number(e.target.value))}
              >
                {rows.map((q) => (
                  <option key={q.n} value={q.n}>
                    #{q.n} · {clock(q.start)}
                    {s.held.includes(q.n) ? ' · Flagged' : ''}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                disabled={busy || i === rows.length - 1}
                onClick={() => change(rows[i + 1].n)}
              >
                Next
              </Button>
            </>
          )}
        </div>
        {!p ? (
          <p>No points match this filter.</p>
        ) : (
          <>
            <div className={css.dual}>
              <div>
                {d.clips[p.n] && (
                  <>
                    <video
                      key={p.n}
                      ref={video}
                      controls
                      playsInline
                      muted
                      preload="metadata"
                      src={d.clips[p.n]}
                      aria-label={'Point ' + p.n + ' review clip'}
                      onError={() => setError('Clip unavailable. Refresh to renew access.')}
                    />
                    <div className={css.line}>
                      <Button size="sm" onClick={() => seek(p.start)}>
                        Replay point
                      </Button>
                      {lastHit && (
                        <Button size="sm" onClick={() => seek(lastHit.t)}>
                          Last touch
                        </Button>
                      )}
                      {[0.25, 0.5, 1].map((x) => (
                        <Button
                          key={x}
                          size="sm"
                          onClick={() => {
                            if (video.current) video.current.playbackRate = x
                          }}
                        >
                          {x}×
                        </Button>
                      ))}
                    </div>
                  </>
                )}
                <h2>
                  Point {p.n} · {d.stoppages.includes(p.n) ? 'Stoppage' : outcomes[p.outcome]}{' '}
                  {held && <Pill tone="warn">Provisional</Pill>}
                </h2>
                <p>
                  Point to {players.slice(p.winner === 'a' ? 0 : 2, p.winner === 'a' ? 2 : 4).join(' / ')} ·{' '}
                  {p.hits.length} contacts
                  {p.violationBy != null && <> · Net-post violation by {players[p.violationBy]}</>}
                </p>
                {s.provisional && held && (
                  <p>
                    <strong>Suggested call</strong> · {players[p.violationBy ?? lastHit?.player ?? p.server]} ·{' '}
                    {p.violationBy == null && lastHit && <>{call(lastHit.shot)} · </>}
                    {outcomes[p.outcome]}
                  </p>
                )}
                {s.provisional && (p.incomplete || p.hits[0]?.pending) && (
                  <p>Opening uncertain. The first contact or its timing may be estimated.</p>
                )}
                <p>{p.reason}</p>
                {p.ending && <p>{p.ending}</p>}
                {p.hits.map(
                  (h, j) =>
                    h.pending && (
                      <p key={j}>
                        <strong>
                          Contact {j + 1} · {players[h.player]}
                        </strong>{' '}
                        {h.note}
                      </p>
                    ),
                )}
                {held && (
                  <div className={style.review}>
                    <strong>{last[p.n] ? wording[last[p.n].action] : 'Awaiting review'}</strong>
                    {events
                      .filter((x) => x.point === p.n)
                      .map((e, j) => (
                        <small key={j}>
                          {wording[e.action]} · {e.time.slice(0, 16).replace('T', ' ')} UTC {e.note}
                        </small>
                      ))}
                    {d.operator ? (
                      <>
                        <label>
                          Review note
                          <textarea
                            className="ui-input"
                            value={note}
                            rows={3}
                            disabled={busy}
                            maxLength={800}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="For a correction, include the contact, player and revised call."
                          />
                        </label>
                        <div className={css.line}>
                          {open.includes(p.n) ? (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busy}
                                onClick={() => void decide('accept')}
                              >
                                Accept frozen call
                              </Button>
                              <Button
                                size="sm"
                                variant="default"
                                disabled={busy || !note.trim()}
                                onClick={() => void decide('correct')}
                              >
                                Record correction
                              </Button>
                            </>
                          ) : (
                            <Button size="sm" disabled={busy} onClick={() => void decide('reopen')}>
                              Reopen point
                            </Button>
                          )}
                        </div>
                      </>
                    ) : (
                      <small>Only administrators can record decisions.</small>
                    )}
                  </div>
                )}
                {error && <p role="alert">{error}</p>}
                <details>
                  <summary>Serve &amp; return · {players[p.server]} serving</summary>
                  <p>
                    {p.firstFault ? 'First fault recorded' : 'No first fault recorded'} · {p.lets} lets
                  </p>
                  {Object.entries(p.opening ?? {}).map(([k, x]) => (
                    <div key={k}>
                      {label(k)} · {call(x)}
                    </div>
                  ))}
                </details>
                <p>
                  Assist · {p.assist != null ? players[p.assist] : '—'}
                  <br />
                  Forced by · {p.creator != null ? players[p.creator] : '—'}
                  <br />
                  Position changes · {p.changes.join(', ') || '—'}
                </p>
              </div>
              <div>
                <strong>Contact sequence</strong>
                <small>
                  Expand a shot for court order and video estimates. Times use the original recording.
                </small>
                {p.hits.map((h, j) => (
                  <div key={p.n + '-' + j} className={h.pending ? css.diff : css.hit}>
                    <details open={h.pending || undefined}>
                      <summary>
                        {j + 1} · {players[h.player]} · {call(h.shot)} {h.smash && call(h.smash)} ·{' '}
                        {call(h.side)} {h.pending ? ' · Review' : ''}
                      </summary>
                      <small>
                        {h.t}s · {call(h.confidence)} confidence · Far left to near right ·{' '}
                        {h.order.map((k) => players[k]).join(' / ')}
                      </small>
                      {d.clips[p.n] && (
                        <Button size="sm" onClick={() => seek(h.t)}>
                          Watch contact {j + 1}
                        </Button>
                      )}
                      {Object.entries(h.labels).map(([k, x]) => (
                        <div key={k}>
                          {label(k)} · {call(x)}
                        </div>
                      ))}
                    </details>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </section>
      <section className={css.box}>
        <details>
          <summary>Independent sample &amp; freeze receipt</summary>
          <p>
            Agreement compares blind readings of sampled openings and rallies. The counts show matching calls
            out of comparable calls. Unaligned contacts are excluded.
          </p>
          {Object.entries(d.reviews).map(([group, v]) => (
            <div key={group}>
              <h2>{label(group)}</h2>
              {Object.entries(v.metrics).map(([k, a]) => (
                <div key={k}>
                  {label(k)} · {a.agree ?? a.matched} / {a.comparable ?? a.total}
                </div>
              ))}
            </div>
          ))}
          <small>SHA-256 · {s.freeze}</small>
        </details>
      </section>
    </main>
  )
}
