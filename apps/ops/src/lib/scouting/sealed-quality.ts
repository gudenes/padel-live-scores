import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { openingOptions } from './opening'
import { shots } from './shots'

// A direct report carries the original manifest, compressed blind chart and both
// sealed readings. Scores are computed from observations, never supplied totals.
export type SealedChecks = {
  version: 1
  manifest: string
  chart: string
  openings: string
  rallies: string
}

type Hit = { t: number; player: number; order: number[]; shot: string; side: string | null; smashType?: string }
type Point = {
  start: number
  end: number
  winner: string
  outcome: string
  firstFault?: number
  contacts: Hit[]
  opening?: Record<string, string>
  incomplete?: boolean
}
type Chart = {
  version: string
  purpose: string
  matchId: string
  runId: string
  players: unknown[]
  rule: string
  source: { sha256: string; duration: number }
  points: Point[]
  observedSets: unknown[]
  fullCoverage: boolean
  windows: { start: number; end: number; checked: boolean; gap?: unknown }[]
  benchmark?: unknown
  delivery?: { parent?: unknown; independent?: SealedChecks }
  reviewLineage?: {
    originalFreeze: string
    reviewedRunId: string
    decisions: string
    samples: { openings: string; rallies: string }
  }
}

type Count = { matched: number; total: number }
type Metrics = Record<string, Count>
type OpeningClip = { id: string; start: number; stop: number; labels: Record<string, string> }
type RallyClip = Point & { point: number; switches: unknown[] }
type FrozenReview<T> = {
  parent: string
  reviewer?: string
  review: { source: string; run: string; clips: T[] }
}
type Replay = (chart: Chart) => { document: unknown; score: { phase: string }; sets: unknown[] }
const sha = (v: string | Buffer) => createHash('sha256').update(v).digest('hex')
const hex = /^[a-f0-9]{64}$/
const body = (v: unknown) => JSON.stringify(v, null, 2) + '\n'
const check = (v: unknown) => {
  if (!v) throw Error('Invalid sealed Ultra checks.')
}
function count(metrics: Metrics, key: string, a: unknown, b: unknown) {
  const item = (metrics[key] ??= { matched: 0, total: 0 })
  item.total++
  if (a === b) item.matched++
}

function unseal<T>(text: string, expected: string, parent: string, c: Chart, independent: boolean) {
  check(typeof text === 'string' && Buffer.byteLength(text) <= 2_000_000 && sha(text) === expected)
  const data: FrozenReview<T> = JSON.parse(text)
  check(data.parent === parent && (independent ? data.reviewer === 'independent' : data.reviewer === undefined))
  check(data.review.run === c.runId && data.review.source === c.source.sha256 && Array.isArray(data.review.clips))
  return data.review.clips
}

// Reproduce the pinned opening selection. Take up to six per end, including
// two second serves when available, then order by the source-seeded key.
function openings(c: Chart, clips: OpeningClip[]) {
  const pool = c.points.flatMap((p, index) => {
    const [serve, reply, third] = p.contacts
    if (!serve) return []
    const key = sha('opening-1.3/' + c.source.sha256 + '/' + (index + 1))
    return [{
      key, p, reply,
      side: serve.order.indexOf(serve.player) < 2,
      second: p.outcome === 'double_fault' || p.firstFault != null,
      start: Math.max(0, serve.t - .6),
      stop: Math.min(c.source.duration, p.end + .45, Math.max((reply?.t ?? serve.t) + 2, (third?.t ?? serve.t) + .45)),
    }]
  }).sort((a, b) => a.key.localeCompare(b.key))
  const plan = [true, false].flatMap(side => {
    const group = pool.filter(item => item.side === side)
    const seconds = group.filter(item => item.second).slice(0, 2)
    const chosen = [...seconds, ...group.filter(item => !item.second).slice(0, 6 - seconds.length)]
    return [...chosen, ...group.filter(item => !chosen.includes(item)).slice(0, 6 - chosen.length)]
  }).sort((a, b) => a.key.localeCompare(b.key))

  check(clips.length === plan.length)
  const metrics: Metrics = {}
  const fields = ['servePlacement', 'serveDepth', 'bodyServe', 'sideGlass', 'returnSide', 'returnType',
    'returnDirection', 'returnDepth', 'returnTechnique', 'returnGlass'] as const
  for (const [i, row] of plan.entries()) {
    const { id, start, stop, labels } = clips[i]
    check(id === 'V' + String(i + 1).padStart(2, '0') && start === row.start && stop === row.stop)
    check(pool.filter(x => x.start === start && x.stop === stop).length === 1)
    check(Object.keys(labels).length === fields.length && labels.servePlacement !== 'n/a')
    for (const key of fields) check(['?', 'n/a', ...openingOptions[key]].includes(labels[key]))
    for (const key of ['servePlacement', 'returnDirection', 'returnTechnique']) {
      const first = row.p.opening?.[key], second = labels[key]
      if (!row.reply && key !== 'servePlacement') continue
      if (first == null || first === 'unknown' || ['n/a', '?', 'unknown'].includes(second)) continue
      count(metrics, key, first, second)
    }
  }
  return { metrics }
}

// One rally per non-empty window, chosen before seeing classifications. A missed
// contact disqualifies the sequence for shot and side comparisons only.
function rallies(c: Chart, clips: RallyClip[]) {
  const plan = c.windows.flatMap(w => {
    const candidates = c.points.flatMap((p, i) => p.start >= w.start && p.start < w.end ? [i] : [])
    if (!candidates.length) return []
    const seed = createHash('sha256').update(c.source.sha256 + '/' + w.start).digest().readUInt32BE()
    return [candidates[seed % candidates.length]]
  })
  check(plan.length > 0 && plan.length === clips.length && new Set(plan).size === plan.length)
  const metrics: Metrics = {}
  const smashes = (p: Point) => p.contacts.filter(h => h.shot === 'smash').length
  for (const [i, index] of plan.entries()) {
    const p = c.points[index], r = clips[i]
    check(r.point === index + 1 && r.start === p.start && r.end === p.end)
    check(['a', 'b'].includes(r.winner) && ['winner', 'forced', 'unforced', 'double_fault'].includes(r.outcome))
    check(Array.isArray(r.switches) && Array.isArray(r.contacts) && r.contacts.length <= 500)
    check(r.contacts.length > 0 || r.outcome === 'double_fault')
    for (const [j, h] of r.contacts.entries()) {
      check(Number.isFinite(h.t) && h.t >= p.start && h.t <= p.end && (!j || h.t > r.contacts[j - 1].t))
      check([0, 1, 2, 3].includes(h.player) && Array.isArray(h.order) && h.order.length === 4 &&
        [0, 1, 2, 3].every(slot => h.order.includes(slot)))
      check(typeof h.shot === 'string' && Object.hasOwn(shots, h.shot) && [null, 'forehand', 'backhand'].includes(h.side))
      check(h.shot === 'smash' ? ['power', 'soft', 'x3'].includes(h.smashType ?? '') : h.smashType == null)
    }
    count(metrics, 'winner', p.winner, r.winner)
    count(metrics, 'outcome', p.outcome, r.outcome)
    count(metrics, 'count', p.contacts.length, r.contacts.length)
    count(metrics, 'final', p.contacts.at(-1)?.shot ?? null, r.contacts.at(-1)?.shot ?? null)
    count(metrics, 'smashCount', smashes(p), smashes(r))
    if (p.contacts.length !== r.contacts.length) continue
    for (const [j, h] of p.contacts.entries()) {
      const repeat = r.contacts[j]
      count(metrics, 'shot', h.shot, repeat.shot)
      if (h.side != null && repeat.side != null) count(metrics, 'side', h.side, repeat.side)
    }
  }
  return { metrics }
}

// Import additionally replays the original freeze. Archive reads already verify
// the stored packet, then repeat the same sample selection and comparison.
export function sealedQuality(chart: Chart, replay?: Replay) {
  const checks = chart.delivery?.independent
  if (checks === undefined) return null
  const lineage = chart.reviewLineage!
  check(!chart.delivery?.parent && checks.version === 1 && chart.version === '1.4' && chart.purpose === 'first-report')
  check(typeof checks.manifest === 'string' && checks.manifest.length < 4096 &&
    sha(checks.manifest) === lineage.originalFreeze && hex.test(lineage.decisions))
  const { sums } = JSON.parse(checks.manifest)
  check(same(Object.keys(sums).sort(), ['admin.json', 'analysis.json', 'chart.json']))
  check(typeof checks.chart === 'string' && checks.chart.length <= 4_000_000)
  const gz = Buffer.from(checks.chart, 'base64')
  check(gz.toString('base64') === checks.chart)
  const bytes = gunzipSync(gz, { maxOutputLength: 12_000_000 })
  check(sha(bytes) === sums['chart.json'])
  const c: Chart = JSON.parse(bytes.toString())
  check(c.version === chart.version && c.purpose === chart.purpose && !c.benchmark && !c.delivery && !c.reviewLineage)
  check(c.runId === lineage.reviewedRunId && c.matchId === chart.matchId && same(c.players, chart.players))
  check(c.source.sha256 === chart.source.sha256 && c.source.duration === chart.source.duration &&
    same(c.rule, chart.rule) && same(c.observedSets, chart.observedSets))
  check(c.fullCoverage === true && c.fullCoverage === chart.fullCoverage && same(c.windows, chart.windows) &&
    c.windows.length <= 500 && c.windows.every(w => w.checked && !w.gap))
  check(c.points.length === chart.points.length && c.points.length <= 500 && c.points.every((p, i) =>
    !p.incomplete && p.winner === chart.points[i].winner && Array.isArray(p.contacts) && p.contacts.length <= 500))

  if (replay) {
    const a = replay(c)
    check(a.score.phase === 'finished' && same(a.sets, c.observedSets))
    check(sha(body(a)) === sums['analysis.json'] &&
      sha(body({ revision: 0, writeId: c.runId, document: a.document })) === sums['admin.json'])
  }
  const scores = unseal<RallyClip>(checks.rallies, lineage.samples.rallies, lineage.originalFreeze, c, true)
  const serves = unseal<OpeningClip>(checks.openings, lineage.samples.openings, lineage.originalFreeze, c, false)
  return { rallies: rallies(c, scores), openings: openings(c, serves) }
}
