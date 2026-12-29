import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { sealedQuality } from '../sealed-quality'
import { archivedQuality } from '../quality-evidence'
import { qualitySummary } from '../data-quality'

const sha = (v: string | Buffer) => createHash('sha256').update(v).digest('hex')
const text = (v: unknown) => JSON.stringify(v, null, 2) + '\n'
const zip = (v: string) => gzipSync(v).toString('base64')
const source = 'f'.repeat(64)
const runId = 'c41ef917-16b2-45b4-9f4b-27dc99a1c9a4'
const matchId = '484f1dd2-c917-44af-9b49-a8628d6e4dc6'
const sets = [{ a: 6, b: 0 }, { a: 6, b: 0 }]
const fakeReplay = () => ({ document: {}, score: { phase: 'finished' }, sets })

function fixture() {
  const shot = (t: number, player: number, key: string, side: string | null) =>
    ({ t, player, order: [0, 1, 2, 3], shot: key, side })
  const points = [1, 601].map(start => ({
    start, end: start + 3, winner: 'a', outcome: 'winner', incomplete: false,
    opening: { servePlacement: 'wide', returnDirection: 'parallel', returnTechnique: 'block' },
    contacts: [shot(start, 0, 'serve', 'forehand'), shot(start + 1, 2, 'return', 'backhand')],
  }))
  const blind = {
    purpose: 'first-report', version: '1.4', matchId, runId, source: { sha256: source, duration: 630 },
    players: [0, 1, 2, 3], rule: 'star', points, fullCoverage: true, observedSets: sets,
    windows: [{ start: 0, end: 600, checked: true }, { start: 600, end: 630, checked: true }],
  }
  const openings = {
    source, run: runId,
    clips: points.map((p, index) => ({ p, key: sha('opening-1.3/' + source + '/' + (index + 1)) }))
      .sort((a,b) => a.key.localeCompare(b.key)).map(({ p }, i) => ({
        id: 'V' + String(i + 1).padStart(2, '0'), start: p.start - .6, stop: p.start + 3,
        labels: { ...p.opening, returnSide: 'backhand', serveDepth: '?', bodyServe: '?', sideGlass: '?',
          returnDepth: '?', returnType: 'low', returnGlass: 'before' },
      })),
  }
  const rallies = { source, run: runId, clips: structuredClone(points).map((p,i) => ({...p, point: i + 1, switches: []})) }
  const reviewed = structuredClone(blind)
  reviewed.runId = '582c4155-7dfd-4051-a20f-9872ad4b2d8e'
  function seal() {
    const manifest = text({ sums: {
      'chart.json': sha(text(blind)), 'analysis.json': sha(text(fakeReplay())),
      'admin.json': sha(text({ revision: 0, writeId: runId, document: {} })),
    } })
    const parent = sha(manifest)
    const independent = {
      version: 1 as const, chart: zip(text(blind)), manifest,
      openings: text({ parent, review: openings }),
      rallies: text({ parent, reviewer: 'independent', review: rallies }),
    }
    const reviewLineage = {
      originalFreeze: parent, reviewedRunId: runId, decisions: 'c'.repeat(64),
      samples: { openings: sha(independent.openings), rallies: sha(independent.rallies) },
    }
    return { ...reviewed, reviewLineage, delivery: { independent } }
  }
  return { seal, blind, reviewed, openings, rallies }
}

function archive(chart: unknown) {
  const manifest = text({ sums: { 'chart.json': sha(text(chart)) } })
  const packet = {
    manifest, format: 'labvision-ultra/1.4', digest: sha(manifest), files: { 'chart.json': zip(text(chart)) },
  }
  const bytes = gzipSync(text({ version: 1, packet }))
  return { archive_gzip: bytes, archive_sha256: sha(bytes), freeze_sha256: packet.digest, parent_sha256: null }
}

describe('sealed independent observations for direct 1.4 reports', () => {
  it('uses the original blind calls even after adjudication, preserving genuine differences', () => {
    const f = fixture()
    f.rallies.clips[0].outcome = 'forced'
    f.reviewed.points[0].outcome = 'forced'
    f.openings.clips[0].labels.returnDirection = '?'
    f.openings.clips[1].labels.servePlacement = 't'
    const chart = f.seal()
    const sample = sealedQuality(chart, fakeReplay)!
    expect(sample.rallies.metrics.outcome).toEqual({matched: 1, total: 2})
    const saved = archivedQuality(matchId, archive(chart))
    expect(saved.sample).toContainEqual({ label: 'Winning pair', known: 2, total: 2 })
    expect(saved.sample).toContainEqual({ label: 'Ending type', known: 1, total: 2 })
    expect(saved.sample).toContainEqual({ label: 'Serve direction', known: 1, total: 2 })
    expect(saved.sample).toContainEqual({ label: 'Return direction', known: 1, total: 1 })
    expect(qualitySummary({points: 2, rows: saved.coverage.rows}, {
      source: 'ultra14', ...saved, video: true, tracking: true,
    })).toMatchObject({score: 96, reason: null})
  })
  it('excludes misaligned hits and unknown sides from the denominator', () => {
    const f = fixture()
    f.rallies.clips[0].contacts.pop()
    f.rallies.clips[1].contacts[1].side = null
    const m = sealedQuality(f.seal(), fakeReplay)!.rallies.metrics
    expect(m.count).toEqual({ matched: 1, total: 2 })
    expect(m.shot).toEqual({ matched: 2, total: 2 })
    expect(m.side).toEqual({ matched: 1, total: 1 })
    expect(m.final).toEqual({ matched: 1, total: 2 })
  })
  it('leaves prior direct reports without a sample unchanged', () => {
    const f = fixture()
    expect(archivedQuality(matchId, archive(f.reviewed)).sample).toEqual([])
    expect(sealedQuality(f.reviewed)).toBeNull()
  })
  it('rejects altered bytes, wrong receipts and altered replay output', () => {
    const f = fixture()
    const c = f.seal()
    expect(() => sealedQuality(c, () => ({...fakeReplay(), document: {changed: true}}))).toThrow()
    for (const field of ['manifest','chart','openings','rallies'] as const) {
      const row = f.seal()
      row.delivery.independent[field] += ' '
      expect(() => sealedQuality(row, fakeReplay)).toThrow()
      expect(() => archivedQuality(matchId, archive(row))).toThrow()
    }
    c.reviewLineage.originalFreeze = '0'.repeat(64)
    expect(() => sealedQuality(c, fakeReplay)).toThrow()
    expect(() => sealedQuality({...f.seal(), delivery: {...f.seal().delivery, parent: {}}})).toThrow()
  })
  it.each([
    ['mismatched match', (f: ReturnType<typeof fixture>) => {f.reviewed.matchId = 'another'}],
    ['different recording', (f: ReturnType<typeof fixture>) => {f.reviewed.source.sha256 = 'a'.repeat(64)}],
    ['reordered players', (f: ReturnType<typeof fixture>) => {f.reviewed.players.reverse()}],
    ['different sample source', (f: ReturnType<typeof fixture>) => {f.openings.source = 'b'.repeat(64)}],
    ['other run', (f: ReturnType<typeof fixture>) => {f.rallies.run = 'different'}],
    ['wrong point', (f: ReturnType<typeof fixture>) => {f.rallies.clips[0].point = 2}],
    ['changed clock', (f: ReturnType<typeof fixture>) => {f.rallies.clips[1].end += .01}],
    ['changed opening', (f: ReturnType<typeof fixture>) => {f.openings.clips[0].start += .01}],
    ['unknown label', (f: ReturnType<typeof fixture>) => {f.openings.clips[0].labels.returnTechnique = 'missing'}],
    ['omitted opening', (f: ReturnType<typeof fixture>) => {f.openings.clips.pop()}],
    ['omitted rally', (f: ReturnType<typeof fixture>) => {f.rallies.clips.pop()}],
    ['bad contact time', (f: ReturnType<typeof fixture>) => {f.rallies.clips[0].contacts[1].t = 400}],
    ['unknown shot', (f: ReturnType<typeof fixture>) => {f.rallies.clips[0].contacts[0].shot = 'invented'}],
    ['unavailable footage', (f: ReturnType<typeof fixture>) => {f.blind.points[1].incomplete = true}],
    ['other point winner', (f: ReturnType<typeof fixture>) => {f.reviewed.points[0].winner = 'b'}],
  ] as const)('rejects a newly hashed but invalid proof with %s', (_what, change) => {
    const f = fixture()
    change(f)
    expect(() => sealedQuality(f.seal(), fakeReplay)).toThrow()
  })
})
