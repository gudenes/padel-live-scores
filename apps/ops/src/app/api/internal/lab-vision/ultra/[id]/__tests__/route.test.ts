import { beforeEach, describe, it, expect, vi } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { compile } from '@/lib/lab-vision/ultra/ultra.mjs'
import { POST } from '../route'
import { gzipSync, gunzipSync } from 'node:zlib'
import { profile } from '@/lib/lab-vision/ultra/tactical.mjs'
import { readReport } from '@/lib/lab-vision/ultra/report'
import { after } from 'next/server'

const { storage } = vi.hoisted(() => ({ storage: vi.fn() }))
vi.mock('@/lib/match-video-storage', () => ({
  videoStorage: () => ({ client: { send: storage }, Bucket: 'tests' }),
}))
vi.mock('next/server', () => ({ after: vi.fn() }))
const { auth, query, release } = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn(), release: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ connect: async () => ({ query, release }) }) }))
vi.mock('@/lib/rate-limit', () => ({ check: () => ({ allowed: true }) }))
const id = randomUUID(),
  jobId = randomUUID(),
  videoId = randomUUID()
const players = [0, 1, 2, 3].map((i) => ({ id: randomUUID(), name: 'Player ' + i }))
const sets = [
  { a: 6, b: 0 },
  { a: 6, b: 0 },
]
type TestContact = Record<string, unknown> & { player: number; t: number; order: number[] }
type TestPoint = Record<string, unknown> & {
  server: number
  winner: string
  contacts: TestContact[]
  opening?: Record<string, unknown>
  serviceReview?: Record<string, unknown>
}
const points: TestPoint[] = [],
  positionChanges: Record<string, unknown>[] = []
for (let i = 0; i < 48; i++) {
  const game = Math.floor(i / 4),
    server = [0, 2, 1, 3][game % 4],
    near = [0, 3].includes(game % 4) ? 'a' : 'b'
  const order = near === 'a' ? [3, 2, 0, 1] : [1, 0, 2, 3],
    start = i * 10 + 1
  const prior = points.at(-1)?.contacts[0].order
  if (prior && prior[0] !== order[0])
    positionChanges.push({
      point: i + 1,
      t: start - 0.2,
      kind: 'ends',
      from: prior,
      to: order,
      confidence: 'high',
      evidence: 'Change of ends',
    })
  const hits = server < 2 ? [server, 2, server ^ 1] : [server, 0]
  const contacts = hits.map((player, j) => ({
    player,
    t: start + j,
    shot: ['serve', 'return', 'smash'][j],
    order,
    side: 'forehand',
    confidence: 'high',
    ...(j === 2
      ? { smashType: 'power', overhead: { call: 'power', swing: 'Full extension', flight: 'Steep rebound' } }
      : {}),
  }))
  points.push({
    start,
    end: start + 4,
    near,
    server,
    winner: 'a',
    outcome: 'winner',
    assistBy: null,
    reason: 'Second bounce',
    confidence: 'high',
    contacts,
    ending: { status: 'no-reply', evidence: 'Second bounce' },
  })
}
const videoSetup = {
  name: 'test.mp4',
  size: 88,
  confirmed: true,
  t: 4,
  recording: 'broadcast',
  order: [3, 2, 0, 1],
  points: [
    [0.3, 0.28],
    [0.7, 0.28],
    [0.87, 0.86],
    [0.13, 0.86],
    [0.24, 0.47],
    [0.76, 0.47],
    [0.4, 0.33],
    [0.56, 0.36],
    [0.36, 0.71],
    [0.7, 0.76],
  ],
  includeBallTracking: true,
}
const chart = {
  version: '1.2',
  purpose: 'first-report',
  matchId: id,
  runId: randomUUID(),
  players,
  source: { processedVideoId: videoId, duration: 800, sha256: '2'.repeat(64) },
  near: 'a',
  firstServer: 0,
  otherServer: 2,
  rule: 'star-point',
  fullCoverage: true,
  observedSets: sets,
  points,
  positionChanges,
  videoSetup,
  windows: [
    { start: 0, end: 600, count: 48, checked: true },
    { start: 600, end: 800, count: 0, checked: true },
  ],
}
const pretty = (x: unknown) => JSON.stringify(x, null, 2) + '\n'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const a = compile(chart)
function pack(c = chart, compiled = a) {
  const manifest = pretty({
    sums: {
      'chart.json': sha(pretty(c)),
      'admin.json': sha(pretty({ revision: 0, writeId: c.runId, document: compiled.document })),
    },
  })
  return { jobId, chart: pretty(c), manifest, digest: sha(manifest), format: 'labvision-ultra/' + c.version }
}
const packet = pack()
const setup = {
  ...videoSetup,
  points: videoSetup.points.map(([x, y]) => ({ x, y })),
  identities: videoSetup.order.map((i) => players[i].name),
  playerNames: players.map((p) => p.name),
  playerIds: players.map((p) => p.id),
  duration: 800,
  matchStart: 1,
  calibrationTime: 4,
  analysisSeconds: 799,
  offset: 0,
}
const manifest = {
  version: 1,
  duration: 800,
  start: 1,
  end: 800,
  chunks: 14,
  chunkSeconds: 60,
  partial: false,
  broadcastOffset: 0,
  includeBallTracking: true,
  activity: { version: 1, duration: 0, timebase: 'source-video-seconds', windows: [] },
  ballEngine: 'sample',
  racketEngine: 'sample',
  sourceDimensions: [1920, 1080],
  inverseHomography: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  coverage: [[1, 400, 0]],
  movement: { version: 1, chunks: 14, timebase: 'source-video-seconds' },
  players: players.map((p, i) => ({ ...p, key: 'p' + i, team: Math.floor(i / 2) })),
  performance: Object.fromEntries(
    players.map((p, i) => [
      'p' + i,
      { distance_m: 15, observed_s: 16, average_speed_kmh: 3, max_speed_kmh: 12 },
    ])
  ),
}
const template = {
  status: 'finished',
  file_name: 'test.mp4',
  byte_size: '88',
  duration_seconds: 800,
  players,
  job_id: jobId,
  setup,
  manifest,
  sets,
  has_scout: false,
}
let row = structuredClone(template),
  concurrent = false,
  badRead = false
const request = (
  action = 'publish',
  body: typeof packet | ReturnType<typeof pack14> = packet,
  digest = body.digest,
  origin = 'https://admin.padellabs.tech'
) =>
  POST(
    new Request('https://admin.padellabs.tech/api/internal/lab-vision/ultra/' + id + '?action=' + action, {
      method: 'POST',
      headers: { origin, 'x-ultra-digest': digest },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  )
const inserted = () => query.mock.calls.filter(([sql]) => sql.startsWith('INSERT'))
beforeEach(() => {
  vi.clearAllMocks()
  row = structuredClone(template)
  concurrent = false
  badRead = false
  auth.mockResolvedValue({ user: { id: randomUUID(), isOperator: true } })
  query.mockImplementation(async (sql: string) => {
    if (sql.startsWith('SELECT m.status')) return { rows: [row] }
    if (sql.startsWith('INSERT')) return { rows: concurrent ? [] : [{ revision: 1 }] }
    if (sql.startsWith('SELECT revision'))
      return {
        rows: [
          {
            revision: 1,
            write_id: chart.runId,
            document: badRead ? {} : JSON.parse(JSON.stringify(a.document)),
            players,
          },
        ],
      }
    return { rows: [] }
  })
})
describe('Ultra first reports', () => {
  it('previews optional 1.3 details and rejects mismatched versions or conflicting returns', async () => {
    const next = structuredClone(chart)
    next.version = '1.3'
    next.points[0].opening = { servePlacement: 'wide', bounceX: 4, bounceY: 6, returnTechnique: 'slice' }
    const result = compile(next)
    expect(result.document.rallies[0]).toMatchObject({
      point: { opening: { servePlacement: 'wide', returnSide: 'forehand' } },
    })
    const body = pack(next, result)
    expect((await request('preview', body)).status).toBe(200)
    expect((await request('preview', { ...body, format: 'labvision-ultra/1.2' })).status).toBe(400)
    next.points[0].opening.returnSide = 'backhand'
    expect(() => compile(next)).toThrow(/return contact/)
    expect(inserted()).toHaveLength(0)
  })
  it('previews without a write and checks the first save', async () => {
    expect(a.ready).toBe(true)
    expect(await (await request('preview')).json()).toMatchObject({
      points: 48,
      contacts: 120,
      saved: false,
      attempts: 24,
    })
    expect(inserted()).toHaveLength(0)
    expect(await (await request()).json()).toMatchObject({ saved: true, digest: packet.digest })
    expect(inserted()).toHaveLength(1)
    expect(release).toHaveBeenCalledTimes(2)
  })
  it('requires an administrator and valid origin', async () => {
    expect((await request('publish', packet, packet.digest, 'https://different.invalid')).status).toBe(403)
    auth.mockResolvedValue({ user: { id: randomUUID(), isScouter: true } })
    expect((await request()).status).toBe(403)
    expect(query).not.toHaveBeenCalled()
  })
  it('rejects altered, benchmark, incomplete and unresolved charts', async () => {
    const uncertain = structuredClone(chart)
    delete uncertain.points[0].contacts[2].overhead
    for (const body of [
      { ...packet, chart: packet.chart + ' ' },
      { ...packet, digest: 'wrong' },
      pack({ ...chart, purpose: 'benchmark' }),
      pack({ ...chart, fullCoverage: false }),
      pack(uncertain),
    ]) {
      expect((await request('publish', body)).status).toBe(400)
    }
    expect((await request('publish', packet, 'stale')).status).toBe(400)
    expect(query).not.toHaveBeenCalled()
  })
  it('rejects the wrong job, score, roster, draft, missing ball engine and sample', async () => {
    for (const diff of [
      { has_scout: true },
      { job_id: randomUUID() },
      { sets: [] },
      { players: [...players].reverse() },
      { manifest: { ...manifest, ballEngine: null } },
      {
        setup: { ...setup, analysisSeconds: 60 },
        manifest: {
          ...manifest,
          end: 61,
          chunks: 2,
          partial: true,
          coverage: [[1, 60, 0]],
          movement: { ...manifest.movement, chunks: 2 },
        },
      },
    ]) {
      row = { ...template, ...diff } as typeof row
      expect((await request()).status).toBe(409)
    }
    expect(inserted()).toHaveLength(0)
  })
  it('rolls back a concurrent first save or changed read-back', async () => {
    concurrent = true
    expect((await request()).status).toBe(409)
    concurrent = false
    badRead = true
    expect((await request()).status).toBe(409)
    expect(query.mock.calls.filter(([q]) => q === 'ROLLBACK')).toHaveLength(2)
  })
})

describe('reviewed tiebreak service turns', () => {
  function tie() {
    // All 12 games are holds. At 1-0 in the tiebreak, player 3 takes player 2’s turn.
    const q = structuredClone(chart)
    for (const p of q.points) {
      p.contacts = p.contacts.slice(0, 1)
      p.winner = p.server < 2 ? 'a' : 'b'
    }
    for (const server of [0, 3, 3]) {
      const t = q.points.length * 10 + 1
      q.points.push({
        ...q.points[0],
        start: t,
        end: t + 4,
        server,
        winner: server < 2 ? 'a' : 'b',
        contacts: [{ ...q.points[0].contacts[0], player: server, t }],
      })
    }
    q.windows[0].count = q.points.length
    q.points[49].serviceReview = {
      atPoint: 50,
      predicted: 2,
      observed: 3,
      time: 491,
      reviewed: true,
      evidence: 'Server in the white kit',
      secondLook: 'Replay confirms right-handed service motion',
    }
    return q
  }
  it('records a same-pair correction once and preserves the second serve turn', () => {
    const result = compile(tie())
    expect(result.document.setup.adjustments).toMatchObject([{ type: 'server', player: 3, videoTime: 491 }])
    expect(result.ledger.slice(-3).map((h) => (h as { player: number }).player)).toEqual([0, 3, 3])
  })
  it.each([
    undefined,
    { secondLook: '' },
    { secondLook: 'Server in the white kit' },
    { reviewed: false },
    { atPoint: 51 },
    { predicted: 1 },
    { observed: 2 },
    { time: 492 },
  ])('rejects missing or inconsistent review %o', (change) => {
    const q = tie()
    const p = q.points[49]
    p.serviceReview = change ? { ...p.serviceReview, ...change } : undefined
    expect(() => compile(q)).toThrow(/Server differs|Invalid tiebreak service review/)
  })
  it.each([
    [1, 0, 1],
    [50, 2, 1],
    [51, 3, 2],
  ])('rejects a regular game, wrong team or mid-turn change at %i', (n, predicted, observed) => {
    const q = tie()
    const p = q.points[n - 1]
    p.server = p.contacts[0].player = observed
    p.serviceReview = {
      ...q.points[49].serviceReview,
      atPoint: n,
      predicted,
      observed,
      time: p.contacts[0].t,
    }
    expect(() => compile(q)).toThrow('Invalid tiebreak service review')
  })
})

const mediaETag = '"' + 'a'.repeat(32) + '"'
function currentChart() {
  return {
    ...structuredClone(chart),
    version: '1.4',
    videoSetup: { ...videoSetup, upload: 'existing' },
    measurementProfile: profile,
    delivery: { jobId, mediaETag },
  }
}
function pack14(c = currentChart(), analysis = compile(c)) {
  const raw = {
    'chart.json': pretty(c),
    'analysis.json': pretty(analysis),
    'admin.json': pretty({ revision: 0, writeId: c.runId, document: analysis.document }),
  }
  const manifest = pretty({ sums: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, sha(v)])) })
  const files = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, gzipSync(v).toString('base64')]))
  return { jobId, format: 'labvision-ultra/1.4', files, manifest, digest: sha(manifest) }
}
describe('Ultra 1.4 first reports', () => {
  beforeEach(() => {
    Object.assign(row, { object_key: 'canonical', broadcast_offset: 0 })
    storage.mockImplementation(async (command) => {
      if (command.constructor.name === 'HeadObjectCommand') return { ETag: mediaETag, ContentLength: 88 }
      throw Object.assign(new Error('missing'), { name: 'NoSuchKey' })
    })
  })
  it('previews without writes and keeps the original measured data', async () => {
    const b = pack14()
    const result = await request('preview', b)
    expect(await result.json()).toMatchObject({
      saved: false,
      version: '1.4',
      points: 48,
      contacts: 120,
      attempts: 24,
      digest: b.digest,
      linkedMeasurements: false,
    })
    expect(inserted()).toHaveLength(0)
    expect(after).not.toHaveBeenCalled()
  })
  it('commits the video scout and the exact freeze together, with no tracking job queued', async () => {
    const b = pack14(),
      r = readReport(id, b)
    let archive: Buffer | undefined
    query.mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.startsWith('SELECT m.status')) return { rows: [row] }
      if (sql.includes('INSERT INTO public.operator_video_scouting_sessions'))
        return { rows: [{ revision: 1 }] }
      if (sql.startsWith('SELECT revision'))
        return { rows: [JSON.parse(JSON.stringify({ ...r, revision: 1, write_id: r.runId }))] }
      if (sql.includes('INSERT INTO public.operator_video_scouting_ultra_sources')) {
        archive = params[8] as Buffer
        return { rows: [{ freeze_sha256: params[5], archive_sha256: params[7], archive_gzip: archive }] }
      }
      return { rows: [] }
    })
    const result = await request('publish', b)
    expect(await result.json()).toMatchObject({ saved: true, preserved: true, version: '1.4', jobId })
    expect(JSON.parse(gunzipSync(archive!).toString()).packet).toEqual(b)
    expect(inserted()).toHaveLength(2)
    expect(query).toHaveBeenCalledWith('COMMIT')
    expect(after).toHaveBeenCalledOnce()
  })
  it('rejects altered measurements even if a replacement file has its own checksum', () => {
    const c = currentChart(),
      a = compile(c)
    const extra = { ...a, tactical: {} }
    expect(() => readReport(id, pack14(c, extra))).toThrow(/analysis differs/)
    const b = pack14()
    b.files['analysis.json'] = gzipSync('{}').toString('base64')
    expect(() => readReport(id, b)).toThrow(/file differs/)
  })
  it('refuses unverified supplemental data and a correction without a stored parent', async () => {
    const c = currentChart()
    Object.assign(c.delivery, { supplementalBall: { reviewed: true } })
    expect((await request('publish', pack14(c))).status).toBe(400)
    const edited = { ...currentChart(), postBenchmark: true, parentRunId: randomUUID() }
    expect((await request('publish', pack14(edited))).status).toBe(400)
    expect(inserted()).toHaveLength(0)
  })
  it('keeps research, incomplete, unreviewed and mismatched reports out of player totals', async () => {
    const b = pack14()
    const c = currentChart()
    c.points[0].contacts[1].pending = true
    for (const different of [
      { ...b, jobId: randomUUID() },
      { ...b, digest: '0'.repeat(64) },
      pack14({ ...currentChart(), purpose: 'benchmark' }),
      pack14({ ...currentChart(), fullCoverage: false }, compile(currentChart())),
      pack14(c),
    ])
      expect((await request('publish', different)).status).toBe(400)
    expect(inserted()).toHaveLength(0)
  })
  it('refuses a changed recording, a draft, a missing parent or an attempt to relink existing tracking', async () => {
    const b = pack14()
    storage.mockResolvedValueOnce({ ETag: 'changed', ContentLength: 88 })
    expect((await request('publish', b)).status).toBe(409)
    row.has_scout = true
    expect((await request('publish', b)).status).toBe(409)
    row.has_scout = false
    for (const field of [
      { parent: { digest: '1'.repeat(64), freeze: '2'.repeat(64) } },
      { local: { attemptId: randomUUID(), receipt: '3'.repeat(64) } },
    ]) {
      const c = currentChart()
      Object.assign(c.delivery, field)
      expect((await request('publish', pack14(c))).status).toBe(409)
    }
    expect(inserted()).toHaveLength(0)
  })
})
