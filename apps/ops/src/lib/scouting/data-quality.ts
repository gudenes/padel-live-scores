import type { UltraCoverage } from './ultra-coverage'
import type { ReportView } from './report-view'
import { classifiedShot, intervalSeconds, shotCoverage } from './coverage-detail'
import { replayPoints } from './video-review'

export type QualityRow = { label: string; known: number; total: number }
export type ReviewEvidence = {
  source: 'ultra14' | 'unlinked' | 'edited'
  coverage?: UltraCoverage
  sample: QualityRow[]
  verified?: QualityRow[]
  video: boolean
  tracking: boolean
}

export function qualityPercent({ known, total }: QualityRow) {
  if (!total) return '—'
  if (known === total) return '100%'
  const percent = (100 * known) / total
  if (percent >= 99.95) return '>99.9%'
  if (percent > 0 && percent < 0.05) return '<0.1%'
  return Number(percent.toFixed(1)) + '%'
}

export type QualityBand = 'high' | 'fair' | 'low'
export const qualityThresholds = { high: 90, fair: 75 } as const

export function qualityBand(value: number): QualityBand {
  return value >= qualityThresholds.high ? 'high' : value >= qualityThresholds.fair ? 'fair' : 'low'
}

// Each eligible field has the same influence, regardless of how many contacts
// the match contains. Keep full precision until the final presentation step.
function meanRate(rows: QualityRow[]) {
  const eligible = rows.filter(r => r.total > 0)
  return eligible.length ? eligible.reduce((sum, r) => sum + r.known / r.total, 0) * 100 / eligible.length : null
}

// Technique is still validated and retained for analysis. A disagreement on
// this optional description cannot override the recorded shot, side or flight.
export function scoredAgreement(row: QualityRow) {
  return row.label !== 'Return technique'
}

type CoverageInput = { points: number; rows: QualityRow[] }
export function qualitySummary(coverage: CoverageInput, review?: ReviewEvidence | null) {
  return calculateQuality(coverage, review, false, true)
}

// Keep signed core-v2 receipts on their original full-sequence calculation.
export function priorCoreQuality(coverage: CoverageInput, review?: ReviewEvidence | null) {
  return calculateQuality(coverage, review, false)
}

// Only for matching receipts sealed under the earlier calculation.
export function originalReceiptQuality(coverage: CoverageInput, review?: ReviewEvidence | null) {
  return calculateQuality(coverage, review, true)
}

function calculateQuality(coverage: CoverageInput, review: ReviewEvidence | null | undefined, historical: boolean, weighted = false) {
  const frozen = review?.source === 'ultra14' ? review.coverage : undefined
  const fields = coverage.points ? meanRate(coverage.rows) : null
  const matched = frozen && frozen.total === coverage.points && frozen.total > 0
  const complete = matched ? frozen.review?.completePoints ?? frozen.unflagged : null
  const denominator = coverage.points + (frozen?.review?.scoreGap?.maximum ?? 0)
  const credits = weighted && matched ? frozen.review?.credits ?? [] : []
  const extra = credits.reduce((sum, p) => sum + p.supported / (p.supported + 1), 0)
  const clean = complete === null ? null : 100 * (complete + extra) / denominator
  const checks = matched ? review?.sample ?? [] : []
  const blindAgreement = meanRate(historical ? checks : checks.filter(scoredAgreement))
  const verified = weighted && matched ? review?.verified : undefined
  if (verified && (verified.length !== checks.length || verified.some((v, i) => {
    const original = checks[i]
    return v.label !== original.label || v.total !== original.total || !Number.isSafeInteger(v.known) ||
      v.known < original.known || v.known > v.total || (!scoredAgreement(v) && v.known !== original.known)
  }))) throw Error('Verified checks must preserve the original comparison sample.')
  const agreement = verified ? meanRate(verified.filter(scoredAgreement)) : blindAgreement
  const winners = checks.find(r => r.label === 'Winning pair')?.total
  const endings = checks.find(r => r.label === 'Ending type')?.total
  const reason = !matched ? 'No matching Ultra review for this revision.'
    : frozen.group === 3 || frozen.starts !== frozen.total || frozen.ends !== frozen.total ||
      frozen.rows[0]?.known !== frozen.total ? 'Required point or shot data is missing.'
    : (frozen.review?.openEndings ?? frozen.disputed) ? 'A point ending still needs review.'
    : (!frozen.full || frozen.partial) && !frozen.review?.gapsLocated
      ? 'Recording gaps could not be tied to individual points.'
    : !winners || winners !== endings || winners > coverage.points ? 'Both outcome checks are required for the same sample.'
    : null
  // Only award 100 for complete data with perfect agreement. The displayed
  // integer determines the band, so rounding cannot move a report up a band.
  const score = !reason && fields !== null && clean !== null && agreement !== null
    ? Math.floor((clean + fields + agreement) / 3)
    : null
  return { score, complete, clean, fields, agreement, reason, ...(verified ? { blindAgreement } : {}) }
}

// Use the same full-match point and contact lists as Points & shots. An
// unrecorded rally cannot be counted by comparing against a separate PBP feed.
export function scoutingCoverage(data: {
  source: ReportView['source']
  scopes: Record<string, Pick<ReportView['scopes'][string], 'points' | 'taps' | 'contacts'>>
}, frozen?: UltraCoverage) {
  const { points, taps, contacts } = data.scopes.all
  const timed = replayPoints(points, taps)
  const intervals = timed.flatMap(p => p.start !== null && p.end !== null ? [{ start: p.start, end: p.end }] : [])
  const rallyTime = data.source === 'video' && intervals.length
    ? { seconds: intervalSeconds(intervals), count: intervals.length } : null
  const byId = new Map(timed.map(p => [p.id, p]))
  const localClasses = () => shotCoverage(contacts.log.map(r => ({ number: byId.get(r.id)!.number, contacts: r.contacts })))
  const gap = (number: number) => {
    const point = timed[number - 1]
    return { number, id: point.id, timed: point.start !== null }
  }
  if (frozen && frozen.total === points.length) {
    const classifications = frozen.classifications ?? localClasses()
    return {
      points: frozen.total,
      contacts: frozen.rows[1].total,
      recording: frozen.recording ?? null,
      classifications,
      shotGaps: classifications.missing.map(gap),
      partialPoints: frozen.review?.partialPoints.map(gap) ?? [],
      rallyTime,
      rows: frozen.rows.map(({ label, known, total, missing }) => ({
        label, known, total, gaps: missing.map(gap),
      })),
    }
  }
  const hits = contacts.log.flatMap(r => r.contacts.map(hit => ({ id: r.id, hit })))
  const played = points.filter(p => ['winner', 'forced', 'unforced', 'net_post'].includes(p.outcome))
  const returns = played.filter(p => p.shot !== 'serve' && p.returnFailure !== 'miss')

  function field<T extends { id: string }>(label: string, rows: T[], present: (item: T) => boolean) {
    const missing = rows.filter(item => !present(item))
    const gaps = [...new Set(missing.map(item => item.id))].map(id => {
      const point = byId.get(id)!
      return { id, number: point.number, timed: point.start !== null }
    })
    return { label, known: rows.length - missing.length, total: rows.length, gaps }
  }

  return {
    points: points.length,
    contacts: hits.length,
    recording: null,
    rallyTime,
    classifications: localClasses(),
    shotGaps: [],
    partialPoints: [],
    rows: [
      field('Point outcome', points, p => ['winner', 'forced', 'unforced', 'double_fault', 'net_post'].includes(p.outcome)),
      ...(data.source === 'video' ? [field('Replay timestamps', timed, p => p.start !== null)] : []),
      field('Shot type', hits, ({ hit }) => classifiedShot(hit.shot)),
      field('Forehand or backhand', hits, ({ hit }) => hit.side === 'forehand' || hit.side === 'backhand'),
      field('Serve direction', played, p => !!p.opening?.servePlacement && p.opening.servePlacement !== 'unknown'),
      field('Return direction', returns, p => !!p.opening?.returnDirection),
      field('Return technique', returns, p => !!p.opening?.returnTechnique),
    ],
  }
}
