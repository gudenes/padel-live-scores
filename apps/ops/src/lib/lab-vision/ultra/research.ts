import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { gunzipSync } from 'node:zlib'
import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { videoStorage } from '@/lib/match-video-storage'
import { pgPool } from '@/lib/db'
import { videoUuid } from '@/lib/scouting/match-video'
import { compile } from './ultra.mjs'

type Hit = {
  player: number
  t: number
  shot: string
  side?: string
  returnType?: string
  smashType?: string
  confidence?: string
  pending?: boolean
  unresolved?: boolean
  secondLook?: string
  order: number[]
  research?: Record<string, { value?: unknown }>
}
type Point = {
  start: number
  end: number
  winner: string
  outcome: string
  violationBy?: number
  server: number
  firstFault?: number
  lets?: number[]
  opening?: Record<string, unknown>
  assistBy?: number
  forcedBy?: number
  reason: string
  reviewed?: boolean
  ending: { evidence?: string; unresolved?: boolean; secondLook?: string; status?: string; checked?: boolean }
  incomplete?: boolean
  unresolved?: boolean
  contacts: Hit[]
}
type Chart = {
  version: string
  purpose: string
  matchId: string
  runId: string
  source: { sha256: string; duration: number }
  players: { id: string; name: string }[]
  points: Point[]
  windows?: { start: number; end: number; count: number; checked: boolean; gap?: boolean }[]
  fullCoverage: boolean
  observedSets: { a: number; b: number }[]
  positionChanges: { point: number; kind: string; t: number }[]
}
type Clip = { sha: string; bytes: number; from: number; length: number }
type ResearchPackage = {
  provisional?: true
  format: string
  matchId: string
  freeze: string
  manifest: string
  chart: string
  held: number[]
  clips: Record<string, Clip>
  stoppages: number[]
  event: string
  round: string
  reviews: Record<string, { digest: string; metrics: Record<string, Record<string, number>> }>
}
export type Summary = {
  id: string
  event: string
  round: string
  digest: string
  freeze: string
  names: string[]
  sets: Chart['observedSets']
  points: number
  contacts: number
  held: number[]
  provisional?: true
  published: string
}
export type Decision = { point: number; action: 'accept' | 'correct' | 'reopen'; note: string; time: string }
type History = { freeze: string; events: (Decision & { operator: string })[] }
export class ResearchError extends Error {}
const hash = (raw: string | Buffer) => createHash('sha256').update(raw).digest('hex')
const hex = /^[a-f0-9]{64}$/
function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new ResearchError(msg)
}
const root = 'scouting-research/1.4/'
function indexKey(id: string) {
  check(videoUuid.test(id), 'Invalid match.')
  return root + 'index/' + id + '.json'
}
function dataKey(id: string, sha: string) {
  indexKey(id)
  check(hex.test(sha), 'Invalid digest.')
  return root + 'data/' + id + '/' + sha + '.json'
}
export function evidenceKey(id: string, sha: string) {
  indexKey(id)
  check(hex.test(sha), 'Invalid clip.')
  return root + 'evidence/' + id + '/' + sha + '.mp4'
}
const historyKey = (s: Summary) => root + 'decisions/' + s.id + '/' + s.digest + '.json'
// A service double fault has two attempts but no live rally. Never infer one from missing hits.
function hasPointEvidence(p: Point) {
  if (!Array.isArray(p.contacts)) return false
  if (p.outcome !== 'double_fault') return p.contacts.length > 0
  return (
    p.contacts.length === 0 &&
    !p.incomplete &&
    p.reviewed === true &&
    Number.isInteger(p.server) &&
    p.server >= 0 &&
    p.server < 4 &&
    p.winner === (p.server < 2 ? 'b' : 'a') &&
    typeof p.firstFault === 'number' &&
    Number.isFinite(p.firstFault) &&
    p.start <= p.firstFault &&
    p.firstFault < p.end &&
    p.ending?.status === 'double-fault' &&
    p.ending.checked === true &&
    !!p.ending.evidence?.trim() &&
    !!p.ending.secondLook?.trim() &&
    p.ending.evidence.trim() !== p.ending.secondLook.trim() &&
    !!p.reason?.trim()
  )
}
export function decodeResearch(id: string, raw: string) {
  check(Buffer.byteLength(raw) <= 2000000, 'Report too large.')
  const b: ResearchPackage = JSON.parse(raw)
  check(
    b.format === 'labvision-ultra/research-1.4' &&
      b.matchId === id &&
      videoUuid.test(id) &&
      hash(b.manifest) === b.freeze,
    'Check the 1.4 freeze and match.',
  )
  const manifest = JSON.parse(b.manifest)
  const bytes = gunzipSync(Buffer.from(b.chart, 'base64'), { maxOutputLength: 12000000 })
  check(hash(bytes) === manifest.sums['chart.json'], 'Chart differs from its freeze.')
  const c: Chart = JSON.parse(bytes.toString())
  check(
    c.version === '1.4' &&
      c.purpose === 'benchmark' &&
      c.matchId === id &&
      (c.fullCoverage === true || (b.provisional === true && c.fullCoverage === false)) &&
      !(c.fullCoverage && c.windows?.some((w) => w.gap)) &&
      c.points.length > 0 &&
      c.points.length <= 500 &&
      c.points.every(
        (p) =>
          (!p.incomplete || (b.provisional === true && !c.fullCoverage)) &&
          Number.isFinite(p.start) &&
          Number.isFinite(p.end) &&
          p.ending?.evidence?.trim() &&
          p.ending.status ===
            (p.outcome === 'winner'
              ? 'no-reply'
              : p.outcome === 'double_fault'
                ? 'double-fault'
                : p.outcome === 'net_post'
                  ? 'net-post'
                  : 'contact') &&
          typeof p.reason === 'string' &&
          p.reason.trim() &&
          hasPointEvidence(p) &&
          p.contacts.length <= 500,
      ),
    'A complete recording with all point endings is required.',
  )
  return { b, c, manifest }
}
// Only opt in after a full pass. A broadcaster cut can hide an opening, never the entire point.
function provisionalChecks(c: Chart, b: ResearchPackage, review: unknown[]) {
  check(
    b.held.length > 0 &&
      typeof c.fullCoverage === 'boolean' &&
      c.windows?.length &&
      Number.isFinite(c.source.duration) &&
      c.source.duration > 0,
    'Missing provisional evidence.',
  )
  const gaps = new Set<string>(),
    overheads = new Set<string>()
  let cursor = 0
  for (const w of c.windows) {
    const points = c.points.filter((p) => p.start >= w.start && p.start < w.end)
    check(
      w.checked === true &&
        w.start === cursor &&
        Number.isFinite(w.end) &&
        w.end > w.start &&
        w.end - w.start <= 600.001 &&
        points.length === w.count,
      'Unchecked interval or point count mismatch.',
    )
    if (w.gap) {
      check(
        !c.fullCoverage &&
          points.some(
            (p) =>
              b.held.includes(c.points.indexOf(p) + 1) &&
              (p.incomplete || p.contacts[0]?.pending || p.contacts[0]?.confidence === 'low'),
          ),
        'Missing footage must be tied to a flagged opening.',
      )
      gaps.add('Check timeline at ' + w.start)
    }
    cursor = w.end
  }
  check(cursor === c.source.duration, 'Unreviewed source interval.')
  let prev = 0
  for (const [i, p] of c.points.entries()) {
    check(
      p.start >= prev &&
        p.end > p.start &&
        p.end <= cursor &&
        p.ending.evidence?.trim() &&
        p.reason.trim() &&
        hasPointEvidence(p) &&
        (!p.incomplete ||
          (!c.fullCoverage &&
            p.contacts.length > 1 &&
            b.held.includes(i + 1) &&
            (p.contacts[0].pending || p.contacts[0].confidence === 'low'))),
      'Missing point evidence or invalid boundaries.',
    )
    prev = p.end
  }
  for (const issue of review) {
    if (!Array.isArray(issue) || issue.length !== 2 || !b.held.includes(issue[0])) continue
    const hit = /^Review overhead ([1-9][0-9]*)$/.exec(issue[1])
    if (hit) {
      const h = c.points[issue[0] - 1]?.contacts[Number(hit[1]) - 1]
      check(
        h && ['smash', 'bandeja', 'vibora', 'rulo', 'gancho'].includes(h.shot),
        'Missing disputed overhead.',
      )
      overheads.add('Reconcile reviewed and native counts for player ' + h.player)
    }
  }
  return { gaps, overheads }
}
export function checkFlags(c: Chart, b: ResearchPackage, review: unknown[], ready: boolean) {
  const provisional = b.provisional === true ? provisionalChecks(c, b, review) : null
  const held = new Set<number>()
  for (const issue of review) {
    if (provisional && Array.isArray(issue)) {
      const [n, contact, why] = issue
      if (
        n === 0 &&
        issue.length === 2 &&
        (provisional.gaps.has(contact) || provisional.overheads.has(contact))
      )
        continue
      if (Number.isInteger(n) && n > 0 && n <= c.points.length) {
        if (
          issue.length === 3 &&
          why === 'low confidence' &&
          Number.isInteger(contact) &&
          c.points[n - 1].contacts[contact - 1]?.confidence === 'low'
        ) {
          held.add(n)
          continue
        }
        if (issue.length === 2 && /^Review overhead [1-9][0-9]*$/.test(contact) && b.held.includes(n)) {
          held.add(n)
          continue
        }
      }
    }
    check(
      Array.isArray(issue) &&
        Number.isInteger(issue[0]) &&
        issue[0] > 0 &&
        issue[0] <= c.points.length &&
        issue.length === 2 &&
        /^(unresolved or partial|Check last live contact or fault|Unresolved contact [1-9][0-9]*)$/.test(
          issue[1],
        ),
      'A timeline, scoring or structural issue is still open.',
    )
    held.add(issue[0])
  }
  const flagged = c.points.flatMap((p, j) =>
    p.ending.unresolved ||
    p.unresolved ||
    p.contacts.some((h) => h.pending) ||
    (provisional && (p.incomplete || held.has(j + 1)))
      ? [j + 1]
      : [],
  )
  check(
    ready === (held.size === 0) &&
      same(
        [...held].sort((a, b) => a - b),
        b.held,
      ) &&
      same(flagged, b.held),
    'Every disputed point must be flagged exactly once.',
  )
  check(same(Object.keys(b.clips), b.held.map(String)), 'Attach evidence for each disputed point.')
  for (const n of b.held) {
    const v = b.clips[n],
      p = c.points[n - 1]
    check(
      hex.test(v.sha) &&
        Number.isInteger(v.bytes) &&
        v.bytes > 0 &&
        v.bytes <= 100000000 &&
        v.from >= 0 &&
        v.from <= p.start &&
        v.from + v.length >= p.end - 0.1 &&
        v.length <= 240,
      'Invalid evidence bounds.',
    )
  }
}
export function replayResearch(id: string, raw: string) {
  try {
    const { b, c, manifest } = decodeResearch(id, raw)
    const a = compile(c)
    check(
      hash(JSON.stringify({ revision: 0, writeId: c.runId, document: a.document }, null, 2) + '\n') ===
        manifest.sums['admin.json'],
      'Scoring replay differs from the frozen document.',
    )
    check(a.score.phase === 'finished' && same(a.sets, c.observedSets), 'Check the final score.')
    checkFlags(c, b, a.review, a.ready)
    check(
      [b.event, b.round].every((x) => typeof x === 'string' && x.trim() && x.length < 150) &&
        b.stoppages.every((n) => Number.isInteger(n) && !!c.points[n - 1]),
      'Invalid report metadata.',
    )
    check(same(Object.keys(b.reviews).sort(), ['openings', 'rallies']), 'Both sample reviews are required.')
    for (const kind of ['openings', 'rallies']) {
      const sample = b.reviews[kind]
      check(
        hex.test(sample.digest) &&
          !!sample.metrics &&
          !!sample.metrics[kind === 'openings' ? 'servePlacement' : 'winner'],
        'Independent review receipts required.',
      )
      for (const metric of Object.values(sample.metrics)) {
        const n = metric.agree ?? metric.matched,
          total = metric.comparable ?? metric.total
        check(
          Number.isInteger(n) && Number.isInteger(total) && n >= 0 && n <= total,
          'Invalid review counts.',
        )
      }
    }
    const summary: Summary = {
      id,
      event: b.event,
      round: b.round,
      digest: hash(raw),
      freeze: b.freeze,
      names: c.players.map((p) => p.name),
      sets: a.sets,
      points: c.points.length,
      contacts: a.ledger.length,
      held: b.held,
      ...(b.provisional === true ? { provisional: true as const } : {}),
      published: new Date().toISOString(),
    }
    return { summary, c, b }
  } catch (e) {
    if (e instanceof ResearchError) throw e
    throw new ResearchError(
      'Unable to verify this 1.4 package. Check the freeze, scoring and review receipts.',
    )
  }
}
export async function checkResearchTarget(c: Chart) {
  const {
    rows: [r],
  } = await pgPool().query(
    `
 SELECT m.status,array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]::text[] AS roster,
 (SELECT jsonb_agg(jsonb_build_object('a',x.pair1_games,'b',x.pair2_games) ORDER BY x.set_number) FROM public.sets x WHERE x.match_id=m.id) AS sets,
 EXISTS(SELECT 1 FROM public.operator_video_scouting_sessions WHERE match_id=m.id) OR EXISTS(SELECT 1 FROM public.operator_scouting_sessions WHERE match_id=m.id) AS scout
 FROM public.matches m WHERE m.id=$1`,
    [c.matchId],
  )
  check(
    r?.status === 'finished' &&
      !r.scout &&
      same(
        r.roster,
        c.players.map((x) => x.id),
      ) &&
      same(r.sets, c.observedSets),
    'There is already a scout or the roster, result or match status changed.',
  )
}
async function get(Key: string, limit = 2000000) {
  const { client, Bucket } = videoStorage()
  try {
    const x = await client.send(new GetObjectCommand({ Bucket, Key }))
    check(x.Body && x.ContentLength && x.ContentLength <= limit && x.ETag, 'Invalid stored report.')
    return { raw: await x.Body.transformToString(), etag: x.ETag }
  } catch (e) {
    if ((e as Error).name === 'NoSuchKey') return null
    throw e
  }
}
async function put(Key: string, Body: string, etag?: string) {
  const { client, Bucket } = videoStorage()
  try {
    await client.send(
      new PutObjectCommand({
        Bucket,
        Key,
        Body,
        ContentType: 'application/json',
        CacheControl: 'private, no-store',
        ...(etag ? { IfMatch: etag } : { IfNoneMatch: '*' }),
      }),
    )
  } catch (e) {
    if (
      [409, 412].includes((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode ?? 0)
    )
      throw new ResearchError('Another version was saved. Reload before continuing.')
    throw e
  }
}
export async function researchSummary(id: string) {
  const obj = await get(indexKey(id), 50000)
  if (!obj) return null
  const s: Summary = JSON.parse(obj.raw)
  check(s.id === id && hex.test(s.digest) && hex.test(s.freeze), 'Invalid report index.')
  return s
}
export async function loadResearch(id: string) {
  const s = await researchSummary(id)
  if (!s) return null
  const obj = await get(dataKey(id, s.digest))
  check(obj && hash(obj.raw) === s.digest, 'Report verification failed.')
  const { b, c } = decodeResearch(id, obj.raw)
  check(b.freeze === s.freeze && same(b.held, s.held), 'Report index mismatch.')
  return { s, b, c }
}
// These objects are written by the correction workflow before switching the active index.
// Always derive their keys from the stored child, never from a client-supplied path.
export async function researchParent(id: string, digest: string) {
  const key = dataKey(id, digest)
  const [index, data, decisions] = await Promise.all([
    get(root + 'versions/' + id + '/' + digest + '.json', 50000),
    get(key),
    get(root + 'decisions/' + id + '/' + digest + '.json'),
  ])
  check(index && data && hash(data.raw) === digest, 'Missing or changed correction history.')
  const prior = replayResearch(id, data.raw)
  const saved = JSON.parse(index.raw)
  check(
    same(saved, { ...prior.summary, published: saved.published }) && typeof saved.published === 'string',
    'The saved correction index differs from its report.',
  )
  return { prior, raw: data.raw, index: index.raw, decisions: decisions?.raw }
}

export async function importResearch(id: string, raw: string, write: boolean, receipt: string | null) {
  const { c, b, summary: s } = replayResearch(id, raw)
  check(!write || receipt === s.digest, 'Preview this exact research report before publishing.')
  await checkResearchTarget(c)
  check(!(await researchSummary(id)), 'This research report is already published.')
  const { client, Bucket } = videoStorage()
  for (const clip of Object.values(b.clips)) {
    const obj = await client.send(new HeadObjectCommand({ Bucket, Key: evidenceKey(id, clip.sha) }))
    check(
      obj.ContentLength === clip.bytes &&
        obj.Metadata?.sha256 === clip.sha &&
        obj.ContentType === 'video/mp4',
      'The review clip has not been verified.',
    )
  }
  if (write) {
    const key = dataKey(id, s.digest)
    if (!(await get(key))) await put(key, raw)
    const stored = await get(key)
    check(stored && hash(stored.raw) === s.digest, 'Snapshot verification failed.')
    await checkResearchTarget(c)
    await put(indexKey(id), JSON.stringify(s))
    check((await loadResearch(id))?.s.digest === s.digest, 'Release read-back failed.')
  }
  return { ...s, matchId: id, research: true, saved: write }
}
export async function history(s: Summary) {
  const obj = s.held.length ? await get(historyKey(s)) : null
  const h: History = obj ? JSON.parse(obj.raw) : { freeze: s.freeze, events: [] }
  check(h.freeze === s.freeze, 'Wrong review version.')
  return { h, tag: obj ? hash(obj.raw) : 'empty', etag: obj?.etag }
}
export function latest(events: Decision[]) {
  return Object.fromEntries(events.map((x) => [x.point, x])) as Record<number, Decision>
}
export function newDecision(s: Summary, body: Record<string, unknown>, user: string) {
  const { point, action, note } = body
  check(
    body.digest === s.digest && typeof point === 'number' && s.held.includes(point),
    'Select a disputed point in the current report.',
  )
  check(action === 'accept' || action === 'correct' || action === 'reopen', 'Choose a review decision.')
  check(
    typeof note === 'string' && note.length <= 800 && (action !== 'correct' || note.trim().length > 0),
    'Describe the correction in 800 characters or less.',
  )
  return {
    point,
    action,
    note: note.trim(),
    time: new Date().toISOString(),
    operator: user,
  } as History['events'][number]
}
export async function saveDecision(id: string, body: Record<string, unknown>, user: string) {
  const s = await researchSummary(id)
  check(s, 'Missing report.')
  const event = newDecision(s, body, user)
  const { h, tag, etag } = await history(s)
  check(tag === body.tag, 'Another reviewer saved changes. Reload this report.')
  const previous = latest(h.events)[event.point]
  const closed = !!previous && previous.action !== 'reopen'
  check(closed === (event.action === 'reopen'), 'Reopen an existing decision before changing it.')
  h.events.push(event)
  const raw = JSON.stringify(h)
  check(Buffer.byteLength(raw) < 1900000, 'Review log is full.')
  await put(historyKey(s), raw, etag)
  const saved = await history(s)
  check(saved.tag === hash(raw), 'Refresh to check the latest decision.')
  return {
    tag: saved.tag,
    event: { point: event.point, action: event.action, note: event.note, time: event.time },
  }
}
export async function researchIndex() {
  const { client, Bucket } = videoStorage()
  const ids: string[] = []
  let token: string | undefined
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket, Prefix: root + 'index/', ContinuationToken: token }),
    )
    for (const x of page.Contents ?? []) {
      const id = x.Key?.split('/')
        .pop()
        ?.replace(/\.json$/, '')
      if (id && videoUuid.test(id)) ids.push(id)
    }
    token = page.NextContinuationToken
  } while (token)
  const results = []
  for (let i = 0; i < ids.length; i += 10) {
    const rows = await Promise.all(
      ids.slice(i, i + 10).map(async (id) => {
        const s = await researchSummary(id)
        if (!s) return null
        const by = latest((await history(s)).h.events)
        return { ...s, open: s.held.filter((n) => !by[n] || by[n].action === 'reopen').length }
      }),
    )
    for (const r of rows) if (r) results.push(r)
  }
  return results.sort((a, b) => b.open - a.open || b.published.localeCompare(a.published))
}
export async function researchView(
  r: NonNullable<Awaited<ReturnType<typeof loadResearch>>>,
  operator: boolean,
) {
  const { s, c, b } = r
  const { h, tag } = await history(s)
  const clips: Record<number, string> = {}
  if (operator && s.held.length) {
    const { client, Bucket } = videoStorage()
    for (const n of s.held)
      clips[n] = await getSignedUrl(
        client,
        new GetObjectCommand({ Bucket, Key: evidenceKey(s.id, b.clips[n].sha) }),
        { expiresIn: 3600 },
      )
  }
  return {
    s,
    tag,
    fullCoverage: c.fullCoverage,
    clips,
    operator,
    events: h.events.map(({ point, action, time, note }) => ({
      point,
      action,
      time,
      note: operator ? note : '',
    })),
    players: c.players.map((p) => p.name),
    stoppages: b.stoppages,
    reviews: b.reviews,
    points: c.points.map((p, j) => ({
      n: j + 1,
      incomplete: !!p.incomplete,
      start: p.start,
      end: p.end,
      winner: p.winner,
      outcome: p.outcome,
      violationBy: p.outcome === 'net_post' ? p.violationBy : undefined,
      server: p.server,
      assist: p.assistBy,
      creator: p.forcedBy,
      firstFault: p.firstFault != null,
      lets: p.lets?.length ?? 0,
      opening: p.opening,
      reason: p.reason,
      ending: p.ending?.secondLook,
      unresolved: p.ending?.unresolved,
      offset: b.clips[j + 1]?.from,
      changes: c.positionChanges?.filter((x) => x.point === j + 1).map((x) => x.kind) ?? [],
      hits: p.contacts.map((x) => ({
        player: x.player,
        t: x.t,
        order: x.order,
        shot: x.shot,
        side: x.side,
        smash: x.smashType,
        flight: x.returnType ?? x.research?.flight?.value,
        pending:
          x.pending ||
          (b.provisional === true && s.held.includes(j + 1) && (x.unresolved || x.confidence === 'low')),
        note: x.pending || (b.provisional === true && s.held.includes(j + 1)) ? x.secondLook : undefined,
        confidence: x.confidence,
        labels: Object.fromEntries(Object.entries(x.research ?? {}).map(([k, v]) => [k, v.value])),
      })),
    })),
  }
}
export type Study = Awaited<ReturnType<typeof researchView>>
