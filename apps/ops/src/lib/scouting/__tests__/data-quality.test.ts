import { expect, it } from 'vitest'
import { shotCoverage } from '../coverage-detail'
import { contactLog } from '../contact-log'
import { qualityBand, qualityPercent, qualitySummary, scoutingCoverage, type ReviewEvidence } from '../data-quality'
import type { TimelinePoint } from '../tracking'

function makeReport(points: TimelinePoint[], source: 'video' | 'admin' = 'video') {
  const taps = points.map((p, index) => ({ id: p.id, start: index, end: 1, touches: [] }))
  const contacts = contactLog(points, [])
  return { source, scopes: { all: { points, taps, contacts } } }
}

it('keeps outcome, replay, contact and opening denominators distinct and groups gaps by point', () => {
  const view = makeReport([
    { id: 'a', number: 1, outcome: 'winner', player: 0, shot: 'serve', side: 'backhand', opening: { servePlacement: 'wide' } },
    { id: 'b', number: 2, outcome: 'double_fault', player: 1 },
    { id: 'c', number: 3, outcome: 'unclassified', player: null },
    { id: 'd', number: 4, outcome: 'forced', player: 1, shot: 'volley', previousPlayer: 2, opening: { servePlacement: 'unknown', returnDirection: 'middle' } },
    { id: 'e', number: 5, outcome: 'unforced', player: 2, shot: 'return', returnFailure: 'miss' },
  ] as TimelinePoint[])
  const q = scoutingCoverage(view)
  expect(q.rows.map(r => [r.label, r.known, r.total])).toEqual([
    ['Point outcome', 4, 5], ['Replay timestamps', 1, 5], ['Shot type', 3, 4],
    ['Forehand or backhand', 1, 4], ['Serve direction', 1, 3], ['Return direction', 1, 1],
    ['Return technique', 0, 1],
  ])
  expect(q.rows[3].gaps.map(p => p.number)).toEqual([4, 5])
  expect(q.rows[3].gaps[0].timed).toBe(false)
})

it('does not imply a missing measurement is zero accuracy or round a gap up to full coverage', () => {
  const rows = scoutingCoverage(makeReport([], 'admin')).rows
  expect(rows.some(r => r.label === 'Replay timestamps')).toBe(false)
  expect(rows.every(r => qualityPercent(r) === '—')).toBe(true)
  expect(qualityPercent({ label: '', known: 0, total: 3 })).toEqual('0%')
  expect(qualityPercent({ label: '', known: 4999, total: 5000 })).toEqual('>99.9%')
  expect(qualityPercent({ label: '', known: 5, total: 7 })).toEqual('71.4%')
})

it('matches the dashboard across flags, incomplete footage, double faults and invalid hit times', async () => {
  const { ultraCoverage } = await import('../ultra-coverage')
  const points = Array.from({ length: 5 }, (_, i) => ({
    winner: 'a', outcome: 'winner', start: i * 10, end: i * 10 + 8,
    contacts: [{ player: 1, t: i * 10, shot: 'serve' }],
  }))
  const chart = { points, fullCoverage: true, source: { duration: 50 }, windows: [{start:0,end:30},{start:30,end:50}] }
  const clean = ultraCoverage(chart, [])
  expect(clean).toMatchObject({ segments: 2, unflagged: 5, total: 5, group: 0 })
  expect(clean.rows[4].total).toBe(0)
  expect(ultraCoverage(chart, [1])).toMatchObject({ group: 1, unflagged: 4 })
  points[1] = { ...points[1], outcome: 'double_fault', contacts: [] }
  Object.assign(points[2], { incomplete: true })
  Object.assign(points[3], { ending: { unresolved: true } })
  expect(ultraCoverage(chart, [1])).toMatchObject({ group: 2, unflagged: 2, partial: 1, disputed: 1 })
  points[4].contacts[0].t = 51
  const missing = ultraCoverage(chart, [1])
  expect(missing).toMatchObject({ group: 3, unflagged: 1 })
  expect(missing.rows[1]).toMatchObject({ known: 3, total: 4, missing: [5] })
})

function qualityFixture() {
  const values = (label: string, known: number, total: number) => ({ label, known, total })
  const rows = [
    values('Timed outcomes', 97, 97), values('Timed shots with a player', 910, 910),
    values('Forehand or backhand', 899, 910), values('Serve direction', 96, 97), values('Return direction', 95, 97),
  ].map(row => ({ ...row, missing: [] as number[] }))
  const coverage = { points: 97, rows }
  const frozen = {
    recording: null, classifications: shotCoverage([]), total: 97, starts: 97, ends: 97, segments: 7, full: true, partial: 0, disputed: 0,
    unflagged: 97, flags: 0, group: 0, rows,
  }
  const review: ReviewEvidence = {
    source: 'ultra14', coverage: frozen, video: true, tracking: true,
    sample: [
      values('Winning pair', 7, 7), values('Ending type', 5, 7), values('Final shot', 6, 7),
      values('Contact count', 5, 7), values('Shot type', 23, 24), values('Forehand or backhand', 23, 24),
      values('Smash count', 7, 7), values('Serve direction', 11, 11), values('Return direction', 12, 12),
      values('Return technique', 9, 11),
    ],
  }
  return { coverage, frozen, review }
}

it('weights point, field and independent review rates equally without letting long rallies dominate', () => {
  const { coverage, review } = qualityFixture()
  const summary = qualitySummary(coverage, review)
  expect(summary.score).toBe(96)
  expect(summary.clean).toBe(100)
  expect(summary.fields).toBeCloseTo(99.14)
  expect(summary.agreement).toBeCloseTo(91.13757)
  review.sample.push({ label: 'No eligible records', known: 0, total: 0 })
  expect(qualitySummary(coverage, review)).toEqual(summary)
  expect([0, 74.99, 75, 89.99, 90, 100].map(qualityBand)).toEqual(['low', 'low', 'fair', 'fair', 'high', 'high'])
})

it('only scores matching complete reports with both sampled outcomes and usable evidence', () => {
  const { coverage, review, frozen } = qualityFixture()
  const unscored = [
    null, { ...review, source: 'edited' as const }, { ...review, sample: [] },
    { ...review, sample: review.sample.slice(1) },
    { ...review, sample: [review.sample[0], { label: 'Ending type', known: 4, total: 5 }] },
    ...[{ total: 96 }, { group: 3 }, { full: false }, { partial: 2 }, { disputed: 1 }]
      .map(change => ({ ...review, coverage: { ...frozen, ...change } })),
  ]
  for (const input of unscored) {
    const stats = qualitySummary(coverage, input)
    expect(stats.score).toBeNull()
    expect(stats.fields).toBeCloseTo(99.14)
  }
  expect(qualitySummary({ points: 0, rows: [] }).fields).toBeNull()
})

it('reserves perfect scores for complete agreement and counts flags once per point', () => {
  const { coverage, review, frozen } = qualityFixture()
  for (const row of [...coverage.rows, ...review.sample]) row.known = row.total
  expect(qualitySummary(coverage, review).score).toBe(100)
  frozen.unflagged = 96
  frozen.flags = 1
  frozen.group = 1
  expect(qualitySummary(coverage, review).score).toBe(99)
  frozen.unflagged = 0
  expect(qualitySummary(coverage, review).score).toBe(66)
})

it('scores a reviewed report with localized interruptions without rewriting its audit', async () => {
  const { ultraCoverage } = await import('../ultra-coverage')
  const gaps = [27, 59, 69]
  const held = [4, 12, 21, 27, 32, 35, 41, 59, 69, 72, 93, 97, 120]
  const points = Array.from({ length: 129 }, (_, i) => ({
    winner: 'a', outcome: 'winner', start: i * 10, end: i * 10 + 9,
    incomplete: gaps.includes(i + 1),
    ending: { unresolved: held.includes(i + 1) && i + 1 !== 59 },
    opening: { servePlacement: 'wide', returnDirection: i < 94 ? 'middle' : undefined },
    contacts: Array.from({ length: i < 27 ? 7 : 6 }, (_, j) => ({
      t: i * 10 + j, player: j % 4, side: j === 0 && i < 7 ? null : 'forehand',
      shot: ['serve', 'return'][j] ?? 'volley',
    })),
  }))
  const windows = [{ start: 0, end: 700, checked: true, gap: true },
    { start: 700, end: 1290, checked: true, gap: false }]
  const chart = { points, fullCoverage: false, source: { duration: 1290 }, windows }
  const decisions = { accepted: held, obscuredServes: gaps }
  const frozen = ultraCoverage(chart, held, decisions)
  const { review } = qualityFixture()
  const counts = [[7,7],[6,7],[6,7],[7,7],[33,38],[36,38],[6,7],[7,11],[8,10],[8,12]]
  review.sample.forEach((row, i) => { [row.known, row.total] = counts[i] })
  function score(coverage: typeof frozen) {
    return qualitySummary({ points: 129, rows: coverage.rows }, { ...review, coverage })
  }
  expect(frozen).toMatchObject({ unflagged: 116, disputed: 12, flags: 13,
    review: { completePoints: 126, openEndings: 0, accepted: 13, partialPoints: gaps } })
  expect(frozen.rows[3]).toMatchObject({ total: 129, known: 126, missing: gaps })
  const result = score(frozen)
  expect(result).toMatchObject({ score: 93, complete: 126, reason: null })
  expect(result.fields).toBeCloseTo(93.9337)
  expect(result.agreement).toBeCloseTo(86.92869)
  expect(result.clean).toBeCloseTo(100 * (126 + 5 / 6) / 129)
  expect(points[26].opening.servePlacement).toBe('wide')
  expect(score(ultraCoverage(chart, held)).score).toBeNull()
  expect(score(ultraCoverage(chart, held, { ...decisions, accepted: held.slice(1) })).score).toBeNull()
  expect(() => ultraCoverage(chart, held, { ...decisions, accepted: [1] })).toThrow()
  windows[1].gap = true
  expect(score(ultraCoverage(chart, held, decisions)).score).toBeNull()
  windows[1].gap = false
  windows[1].checked = false
  expect(score(ultraCoverage(chart, held, decisions)).score).toBeNull()
  windows[1].checked = true
  points[0].end = -1
  expect(score(ultraCoverage(chart, held, decisions)).score).toBeNull()
})

it('keeps optional technique evidence without letting it decide publication', async () => {
  const { originalReceiptQuality } = await import('../data-quality')
  const { coverage, review } = qualityFixture()
  const summary = qualitySummary(coverage, review)
  expect(originalReceiptQuality(coverage, review).agreement).toBeCloseTo(90.21)
  const technique = review.sample.find(row => row.label === 'Return technique')!
  technique.known = 0
  expect(qualitySummary(coverage, review)).toEqual(summary)
  expect(review.sample).toContain(technique)
  expect(qualitySummary(coverage, {...review, sample: review.sample.slice(0, -1)})).toEqual(summary)
  review.sample.find(row => row.label === 'Return direction')!.known = 0
  expect(qualitySummary(coverage, review).score).toBeLessThan(summary.score!)
  expect(qualitySummary(coverage, { ...review, sample: [technique] }).score).toBeNull()
})
