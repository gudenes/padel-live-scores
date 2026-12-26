// Create one research package from an independently checked local project.
// No network access. The production importer verifies the chart and target again.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { compile } from '../src/lib/lab-vision/ultra/ultra.mjs'

const [directory, id, receipt, output, optionsFile] = process.argv.slice(2)
assert(
  directory && id && receipt && output,
  'Usage: node scripts/package-ultra-research.mjs PROJECT_DIR MATCH_UUID FREEZE_SHA OUTPUT_JSON [OPTIONS_JSON]',
)
const read = (f) => readFileSync(f, 'utf8')
const json = (f) => JSON.parse(read(f))
const sha = (s) => createHash('sha256').update(s).digest('hex')
const m = json(join(directory, 'project.json')).matches.find((m) => m.matchId === id)
assert(
  m && m.eligibility === 'unscouted' && m.digest === receipt && m.reviewer === 'independent',
  'Check match, eligibility and independent review',
)
const d = join(directory, id),
  r = json(join(d, 'Freeze receipt.json'))
const { clips = {}, stoppages = [], provisional = false } = optionsFile ? json(optionsFile) : {}
assert(
  ((r.complete === true && !r.partial) ||
    (provisional === true && r.partial === true && r.complete === false)) &&
    (provisional === false || (provisional === true && r.held.length > 0)) &&
    r.matchId === id &&
    r.digest === receipt,
  'A complete recording and matching receipt are required',
)
const manifest = read(join(d, 'Frozen Ultra/manifest.json')),
  chart = read(join(d, 'Frozen Ultra/chart.json'))
assert.equal(sha(manifest), receipt)
const sums = JSON.parse(manifest).sums
assert.equal(sha(chart), sums['chart.json'])
const c = JSON.parse(chart),
  a = compile(c)
assert.equal(c.version, '1.4')
assert.equal(c.purpose, 'benchmark')
assert.equal(c.matchId, id)
assert.equal(c.fullCoverage, r.complete)
assert.equal(a.ready, r.ready)
assert.equal(a.score.phase, 'finished')
assert.equal(
  sha(JSON.stringify({ revision: 0, writeId: c.runId, document: a.document }, null, 2) + '\n'),
  sums['admin.json'],
)
const reviews = {}
for (const kind of ['openings', 'rallies']) {
  const f = join(d, 'Independent reviews', kind)
  const agreement = json(f + '-agreement.json')
  assert.equal(agreement.parent, receipt)
  assert.equal(agreement.reviewDigest, sha(read(f + '.json')))
  assert.equal(agreement.reviewDigest, json(join(d, 'Independent reviews/digests.json'))[kind])
  reviews[kind] = { digest: agreement.reviewDigest, metrics: agreement.metrics ?? agreement.events.metrics }
}
// Use a separately checked clip map for held points. Only original, verified
// source intervals belong here. Stoppages count for score continuity only.

assert.deepEqual(Object.keys(clips), r.held.map(String), 'Attach the review clip map for these points')
const raw = JSON.stringify({
  format: 'labvision-ultra/research-1.4',
  ...(provisional === true ? { provisional: true } : {}),
  matchId: id,
  freeze: receipt,
  manifest,
  chart: gzipSync(chart).toString('base64'),
  event: m.event,
  round: m.round,
  reviews,
  held: r.held,
  clips,
  stoppages,
})
writeFileSync(output, raw, { flag: 'wx', mode: 0o600 })
console.log(
  JSON.stringify({
    id,
    receipt,
    digest: sha(raw),
    points: c.points.length,
    contacts: a.ledger.length,
    held: r.held,
  }),
)
