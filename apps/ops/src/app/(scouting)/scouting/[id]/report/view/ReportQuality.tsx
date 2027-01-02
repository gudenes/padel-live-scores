'use client'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import ContextHint from '@/components/ContextHint'
import { CaretDown, Info } from './Icons'
import { Button } from '@/components/ui'
import { qualityBand, qualityPercent, qualitySummary, scoredAgreement, scoutingCoverage, type QualityRow, type ReviewEvidence } from '@/lib/scouting/data-quality'
import { minuteClock } from '@/lib/scouting/coverage-detail'
import { shots, type Shot } from '@/lib/scouting/shots'
import type { UltraVersion } from '@/lib/scouting/scout-version'
import type { ReportView } from '@/lib/scouting/report-view'
import styles from './quality.module.css'

function Help({ label, text }: { label: string; text: string }) {
  return (
    <Button type="button" size="sm" variant="ghost" aria-label={'About ' + label}>
      <Info size={14} />
      <ContextHint label={label} text={text} />
    </Button>
  )
}

const fieldNotes: Record<string, string> = {
  'Timed outcomes': 'Points with a winning pair, an ending type and valid start and end times in the recording.',
  'Timed shots with a player': 'Logged contacts with a player, shot type and valid time in sequence, including serves.',
  'Point outcome': 'Points with a winner, forced error, unforced error or double fault. Score-only entries lack an outcome.',
  'Replay timestamps': 'Points with both a start and a later end time. This checks timestamps only.',
  'Shot type': 'Logged contacts with a recorded shot classification.',
  'Forehand or backhand': 'Logged contacts with a known racket side. An unknown side can still have a valid shot type.',
  'Serve direction': 'Serves with a recorded direction such as wide, middle or T. Obscured estimates stay in the denominator only. Double faults do not count as live serves.',
  'Return direction': 'Returns with a recorded direction across court, down the line or through the middle.',
  'Return technique': 'Returns with a recorded technique such as a drive, block or slice.',
}

const reviewNotes: Record<string, string> = {
  'Winning pair': 'Did both readings credit the same team with winning the rally?',
  'Ending type': 'Did both readings classify the ending the same way? A winner and a forced error can give the same pair the point.',
  'Final shot': 'Did both readings identify the same final shot type?',
  'Contact count': 'Did both readings count the same number of contacts in the rally?',
  'Smash count': 'Did both readings count the same number of smash attempts, including rallies with none?',
  'Shot type': 'The reviewer compared individual shots only in rallies where both readings counted the same number of hits.',
  'Forehand or backhand': 'Only aligned hits with a known side in both readings count.',
}

function explain(row: QualityRow, sample: boolean) {
  const { label, known, total } = row
  if (!sample) return fieldNotes[label] + (total ? ' ' + (total - known) + ' missing.' : ' No eligible records.')
  const contact = label === 'Shot type' || label === 'Forehand or backhand'
  const unit = contact ? 'comparable hits' : reviewNotes[label] ? 'sampled rallies' : 'comparable openings'
  const note = reviewNotes[label] ?? 'Serve and return checks use a separate sample of up to six openings from each camera end. Unclear or inapplicable calls are excluded.'
  return known + ' of ' + total + ' ' + unit + ' matched. ' + note
}

function Measures({ rows, sample = false, selection }: { rows: QualityRow[]; sample?: boolean; selection?: string }) {
  return (
    <dl className={styles.measures}>
      {rows.map(row => (
        <div key={row.label}>
          <dt>{row.label}<Help label={row.label} text={row.label === 'Winning pair' && selection
            ? row.known + ' of ' + row.total + ' checks agreed on which team won the point. ' + selection
            : explain(row, sample)} /></dt>
          <dd>
            <strong data-band={row.total ? qualityBand(row.known * 100 / row.total) : undefined}>{qualityPercent(row)}</strong>
            <span>{row.total > 0 ? row.known + ' / ' + row.total : 'No data'}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

type Coverage = ReturnType<typeof scoutingCoverage>
type ReviewState = ReviewEvidence | 'loading' | 'stale' | 'error' | null

const verdicts = { high: 'High quality', fair: 'Fair quality', low: 'Low quality' } as const
const formula = 'Data Quality v2 averages weighted point coverage, field coverage and sample agreement with equal weights. Reviewed reports can include verified corrections. The score rounds down. Agreement comes from a sample. Open How to read for the color scale.'

const asRate = (value: number | null) => value === null ? '—' : qualityPercent({ label: '', known: value, total: 100 })

const shotNote = 'All 18 shot types count, including serves and returns. Unknown labels stay in the total. Open Field coverage to see the shot breakdown.'
const minuteNote = 'Checked recording time in minutes and seconds. Overlaps count once. Unchecked segments and segments with gaps are excluded. The first row below shows rally time when point timestamps are available.'

function Overview({ coverage, version, score, fields, pending }: {
  coverage: Coverage
  version?: UltraVersion
  score: number | null
  fields: number | null
  pending: boolean
}) {
  const { classifications, recording } = coverage
  const shotRate = classifications?.total ? classifications.classified * 100 / classifications.total : null
  const timeRate = recording ? recording.seconds * 100 / recording.duration : null
  const band = score === null ? null : qualityBand(score)
  const value = score ?? fields
  const display = score ?? asRate(fields)
  return (
    <section className={styles.overview} aria-label="Quality summary" aria-busy={pending}>
      <div className={styles.verdict}>
        <div className={styles.ring} data-band={band ?? undefined} role="img"
          aria-label={pending ? 'Checking review' : band ? 'Quality score ' + score + ' out of 100' : 'Field coverage ' + display}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="44" />
            {!pending && value !== null && <circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray={value + ' 100'} />}
          </svg>
          <div aria-hidden="true">
            <strong>{pending ? '…' : display}</strong>
            <span>{score === null ? 'coverage' : 'out of 100'}</span>
          </div>
        </div>
        <div>
          <h3>{pending ? 'Checking…' : band ? verdicts[band] : 'Coverage only'}
            {!pending && <Help label="Quality score" text={band ? formula : 'Scoring requires a verified point record and independent outcome checks. This ring shows average field coverage.'} />}
          </h3>
          <p>{version && <>Ultra {version} · </>}All sets</p>
        </div>
      </div>
      <dl className={styles.highlights} aria-label="Data coverage">
        <div>
          <dt>Shots classified<Help label="Shots classified" text={shotNote} /></dt>
          <dd><strong>{pending ? '…' : asRate(shotRate)}</strong>
            <span>{pending ? 'Checking shots' : classifications?.total ? classifications.classified + ' / ' + classifications.total + ' shots' : 'No shots logged'}</span>
          </dd>
        </div>
        <div>
          <dt>Minutes covered<Help label="Minutes covered" text={minuteNote} /></dt>
          <dd><strong>{pending ? '…' : asRate(timeRate)}</strong>
            <span>{pending ? 'Checking video' : recording ? minuteClock(recording.seconds) + ' / ' + minuteClock(recording.duration) : 'No time log'}</span>
          </dd>
        </div>
      </dl>
    </section>
  )
}

function Factor({ label, caption, value, children }: {
  label: string
  caption: string
  value: number | null
  children: ReactNode
}) {
  return (
    <details className={styles.factor}>
      <summary>
        <span className={styles.label}>{label}</span>
        <span className={styles.caption}>{caption}</span>
        <span className={styles.track} aria-hidden="true">
          {value !== null && <span data-band={qualityBand(value)} style={{ width: value + '%' }} />}
        </span>
        <strong>{asRate(value)}</strong>
        <CaretDown size={16} />
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  )
}

function PointLinks({ points, matchId, video, label }: {
  points: Coverage['rows'][number]['gaps']
  matchId: string
  video?: boolean
  label: string
}) {
  return (
    <div className={styles.points}>
      {points.map(p => p.timed && video ? (
        <a key={p.id} href={'/scouting/' + encodeURIComponent(matchId) + '/report?point=' + encodeURIComponent(p.id)}
          aria-label={'Review point ' + p.number + ' · ' + label} target="_blank" rel="noopener noreferrer">
          P{p.number}
        </a>
      ) : <span key={p.id}>P{p.number}</span>)}
    </div>
  )
}

function ClassificationTable({ data }: { data: Coverage['classifications'] }) {
  if (!data.total) return null
  const counts = (Object.keys(shots) as Shot[]).map(key => ({ label: shots[key], known: data.counts[key], total: data.total }))
  counts.sort((a, b) => b.known - a.known)
  const observed = counts.filter(row => row.known > 0).length
  const rows = [...counts, { label: 'Unclassified', known: data.total - data.classified, total: data.total }]
  return (
    <details className={styles.types}>
      <summary>Shot classifications · {observed} of {counts.length} types recorded</summary>
      <p>Each share uses all {data.total} logged contacts. A zero means the scout recorded no shots of that type. Only unclassified contacts lack a type.</p>
      <dl>
        {rows.map(row => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>
              <span className={styles.track} aria-hidden="true"><span style={{ width: row.known * 100 / data.total + '%' }} /></span>
              <b>{qualityPercent(row)}</b>
              <span>{row.known} / {data.total}</span>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export function QualityBreakdown({ coverage, matchId, evidence, retry, ultraVersion }: {
  ultraVersion?: UltraVersion
  coverage: Coverage
  matchId: string
  evidence: ReviewState
  retry: () => void
}) {
  const review = typeof evidence === 'object' ? evidence : null
  const frozen = review?.coverage
  const version = review?.source === 'ultra14' ? '1.4' : ultraVersion
  const headline = (row: QualityRow) => row.label === 'Winning pair' || row.label === 'Ending type'
  const primary = review?.sample.filter(headline) ?? []
  const scored = review?.sample.filter(scoredAgreement) ?? []
  const more = scored.filter(row => !headline(row))
  const optional = review?.sample.filter(row => !scoredAgreement(row)) ?? []
  const checked = review?.sample.find(row => row.label === 'Winning pair')?.total ?? 0
  const sampleShare = checked > 0 && checked <= coverage.points
    ? qualityPercent({ label: '', known: checked, total: coverage.points }) : undefined
  const bySegment = !!checked && checked === frozen?.segments
  const selection = bySegment
    ? 'One rally per video segment with live play was chosen from ' + coverage.points + ' points. The recording and segment start determine the choice, independently of the result.'
    : undefined
  const gaps = coverage.rows.filter(row => row.gaps.length)
  if (coverage.shotGaps?.length) {
    const { total, classified } = coverage.classifications
    gaps.unshift({ label: 'Shots classified', known: classified, total, gaps: coverage.shotGaps })
  }
  const affected = new Set(gaps.flatMap(row => row.gaps.map(p => p.id))).size
  const pending = evidence === 'loading'
  const cut = frozen?.review?.scoreGap
  const credits = frozen?.review?.credits ?? []
  const possible = coverage.points + (cut?.maximum ?? 0)
  const { score, complete, clean, fields, agreement, reason, blindAgreement } = qualitySummary(coverage, review)
  const fieldsCount = coverage.rows.filter(row => row.total > 0).length
  const fieldSummary = affected ? affected + (affected === 1 ? ' point' : ' points') + ' with missing fields'
    : fields === null ? 'No data' : 'No missing fields'
  const checkedSummary = checked ? checked + ' of ' + coverage.points + ' rallies checked' : evidence === 'error' || evidence === 'stale' ? 'Review unavailable' : 'No sample linked'
  const { recording, rallyTime } = coverage
  return (
    <div className={styles.quality}>
      <Overview coverage={coverage} version={version} score={score} fields={fields} pending={pending} />
      {evidence === 'error' ? (
        <div role="alert" className={styles.message}>
          <p>Couldn’t load the review. The scouting counts are still available.</p>
          <Button size="sm" type="button" onClick={retry}>Try again</Button>
        </div>
      ) : evidence === 'stale' ? <p role="status">The report changed. Refresh the server copy to see the latest figures.</p>
        : review?.source === 'edited' ? <p>The original review applies to an earlier revision of this scout.</p>
        : frozen && reason && <p>{reason}</p>}
      {cut && <p role="note">Broadcast gap after recorded point {cut.after}. {cut.maximum === 1 ? 'The alternate recording confirms the game at 1–0 in set two.' : 'The score moves from 4–3, 40–30 to 5–3, 15–0.'}
        The report counts {coverage.points} timed outcomes. {cut.maximum === 1 ? 'One missing point counts toward the score only.' : 'Quality allows for up to ' + cut.maximum + ' missing points.'}
        No player statistics or movement are attributed to the gap. Movement is available only for verified segments.</p>}
      {pending ? (
        <div className={styles.loading} role="status" aria-label="Loading data quality">
          <span /><span /><span />
        </div>
      ) : (
        <div className={styles.factors}>
          <Factor label={frozen ? (credits.length ? 'Weighted point coverage' : 'Complete points') : 'Point records'}
            caption={frozen && complete !== null ? credits.length ? complete + ' complete · ' + credits.length + ' partial credits' : complete + ' of ' + possible + (cut ? ' possible points' : ' points') : coverage.points + (coverage.points === 1 ? ' point recorded' : ' points recorded')}
            value={clean}>
            {frozen && <>
              <p><b>Data Quality v2</b> · {complete} of {possible} full sequences.</p>
              <p>Complete points have a timed outcome, recorded play from start to finish and no open flags. A partially visible point keeps its result.</p>
              <dl className={styles.facts}>
                <div><dt>Timed outcomes</dt><dd>{frozen.rows[0].known} / {possible}</dd></div>
                <div><dt>Partial points</dt><dd>{frozen.partial}</dd></div>
                <div><dt>Accepted calls</dt><dd>{frozen.review?.accepted ?? 0}</dd></div>
                <div><dt>Open endings</dt><dd>{frozen.review?.openEndings ?? frozen.disputed}</dd></div>
              </dl>
              {coverage.partialPoints.length > 0 && <>
                <p>A single documented missing serve or first fault earns proportional credit. Other gaps receive zero sequence credit.{!!frozen.review?.obscuredServes.length && ' Obscured serve directions also reduce field coverage.'}</p>
                {credits.length > 0 && <details>
                  <summary>Partial credit · {credits.length} {credits.length === 1 ? 'point' : 'points'}</summary>
                  <p>Divide supported contacts by that count plus one. An estimated strike adds no observed shot. Full rally metrics still exclude partial points.</p>
                  <dl className={styles.facts}>{credits.map(c => <div key={c.number}><dt>P{c.number} · {c.kind === 'fault' ? 'First fault' : 'Serve'}</dt>
                    <dd>{c.supported} / {c.supported + 1} · {qualityPercent({label: '', known: c.supported, total: c.supported + 1})}</dd></div>)}</dl>
                </details>}
                <PointLinks points={coverage.partialPoints} matchId={matchId} video={review?.video} label="Partial point" />
              </>}
            </>}
            {review && <p><span>{review.video ? 'Video ready' : 'Video unavailable'}</span> · <span>{review.tracking ? (frozen && !frozen.full ? 'Player movement only' : 'Tracking complete') : 'Tracking unavailable'}</span></p>}
            {rallyTime && <p>{minuteClock(rallyTime.seconds)} in {rallyTime.count} timed {rallyTime.count === 1 ? 'rally' : 'rallies'}. Rally time excludes the breaks between points.</p>}
            {!!recording?.flagged && <p>{recording.flagged} recording segments with gaps excluded.</p>}
            {!frozen && <p>Complete point counts require a matching Ultra review.</p>}
          </Factor>
          <Factor label="Field coverage" caption={fieldSummary} value={fields}>
            <p>Average of {fieldsCount} eligible fields across {coverage.points} points and {coverage.contacts} logged contacts. Each field counts equally.</p>
            <Measures rows={coverage.rows} />
            {!frozen && <p>Directions exclude double faults. Returns also exclude serve winners and misses. A dash means no eligible records.</p>}
            {affected > 0 && (
              <details className={styles.gaps}>
                <summary>Missing fields · {affected} {affected === 1 ? 'point' : 'points'} <span className={styles.gapShare}>({qualityPercent({ label: '', known: affected, total: coverage.points })})</span></summary>
                <p>Points can appear in more than one row. {review?.video && 'Linked points open Video review in a new tab.'}</p>
                {gaps.map(row => (
                  <div key={row.label}>
                    <b>{row.label} · {row.total - row.known} missing</b>
                    <PointLinks points={row.gaps} matchId={matchId} video={review?.video} label={row.label} />
                  </div>
                ))}
              </details>
            )}
            {coverage.classifications && <ClassificationTable data={coverage.classifications} />}
          </Factor>
          <Factor label={review?.verified ? 'Verified agreement' : 'Sample agreement'} caption={checkedSummary} value={agreement}>
            {review?.verified && blindAgreement != null && <>
              <p>Blind agreement was {blindAgreement.toFixed(2)}%. Video review resolved {review.verified.reduce((sum, row, i) => sum + row.known - review.sample[i].known, 0)} individual differences. The score uses the reviewed figures below.</p>
              <Measures rows={review.verified.filter(scoredAgreement)} sample selection="Includes original matches and individually verified decisions. Each check counts once." />
              <h4>Original blind comparisons</h4>
            </>}
            {review?.sample.length ? (
              <>
                <p>{sampleShare && <>The independent review checked {sampleShare} of points. </>}{bySegment && <>One rally per video segment with live play. </>}The average uses {scored.filter(row => row.total > 0).length} check categories. Accepted calls leave the original comparisons unchanged.</p>
                <Measures sample selection={selection} rows={primary} />
                {more.length > 0 && (
                  <details>
                    <summary>More agreement checks ({more.length})</summary>
                    <Measures sample rows={more} />
                  </details>
                )}
                {optional.length > 0 && (
                  <details>
                    <summary>Optional observations · excluded from the score</summary>
                    <p>The original return technique readings are preserved. A difference here needs no ruling.</p>
                    <Measures sample rows={optional} />
                  </details>
                )}
              </>
            ) : <p>No independent sample is linked to this report.</p>}
          </Factor>
        </div>
      )}
    </div>
  )
}

export default function ReportQuality({ data, matchId, revision, ultraVersion, provisional }: {
  provisional?: ReviewEvidence
  ultraVersion?: UltraVersion
  data: ReportView
  matchId: string
  revision: number
}) {
  const video = !provisional && data.source === 'video' ? data.processedVideoId : null
  const [evidence, setEvidence] = useState<ReviewState>(provisional ?? (video ? 'loading' : null))
  const frozen = evidence && typeof evidence === 'object' ? evidence.coverage : undefined
  const coverage = useMemo(() => scoutingCoverage(data, frozen), [data, frozen])
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!video) return
    const controller = new AbortController()
    const { signal } = controller
    const query = new URLSearchParams({ revision: String(revision), video })
    async function load() {
      try {
        const res = await fetch('/api/internal/video-scouting/' + encodeURIComponent(matchId) + '/quality?' + query,
          { signal, cache: 'no-store' })
        const result = res.ok ? await res.json() : res.status === 409 ? 'stale' : 'error'
        if (!signal.aborted) setEvidence(result)
      } catch {
        if (!signal.aborted) setEvidence('error')
      }
    }
    void load()
    return () => controller.abort()
  }, [matchId, revision, video, attempt])

  return <QualityBreakdown ultraVersion={ultraVersion} coverage={coverage} matchId={matchId} evidence={evidence}
    retry={() => { setEvidence('loading'); setAttempt(n => n + 1) }} />
}
