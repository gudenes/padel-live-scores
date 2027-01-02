import { gzipSync } from 'node:zlib'
import { recoverOriginal } from '../protected-revision'
import targets from '../protected-targets.json'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { POST } from '@/app/api/internal/lab-vision/ultra/[id]/route'
import { predecessorHash } from '../tracking-predecessor'
import { sha } from '../standard14'

// Exercise the real recording, SQL, viewer, scout and shot-map paths. Packet
// replay and the research archive are independently covered by the route tests.
vi.mock('../report', async original => ({
  ...await original<typeof import('../report')>(), readReport: () => report,
}))
vi.mock('../standard14', async original => ({
  ...await original<typeof import('../standard14')>(), archive14: async () => gzipSync(JSON.stringify({version:1,packet:{digest:report.digest}})),
}))
vi.mock('@/lib/auth', () => ({ auth: () => ({ user: { id: owner, isOperator: true } }) }))
vi.mock('@/lib/rate-limit', () => ({ check: () => ({ allowed: true }) }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ connect: () => ({ query, release() {} }) }) }))
vi.mock('@/lib/match-video-storage', () => ({ videoStorage: () => ({ client: { send }, Bucket: 'test' }) }))
vi.mock('next/server', () => ({ after: vi.fn() }))

const owner = randomUUID(), id = randomUUID(), videoId = randomUUID(), jobId = randomUUID()
const oldId = randomUUID(), attemptId = randomUUID(), base = `analysis/${jobId}/${attemptId}/`
const players = ['Arturo Coello Manso', 'Ana Perez Gomez', 'Ana Perez Franco', 'Guillermo Collado Losada'].map(name => ({ id: randomUUID(), name }))
const file = { name: 'match.mp4', size: 88, lastModified: 1 }
const order = [0, 1, 3, 2]
const points = [[.3,.3],[.7,.3],[.9,.9],[.1,.9],[.2,.5],[.8,.5],[.4,.4],[.6,.4],[.3,.7],[.7,.7]]
const calibration = {
  version: 1, file, recording: 'broadcast', confirmed: true, source: 'manual',
  matchStart: 10, duration: 60, offset: 31674, calibrationTime: 11,
  playerIds: players.map(p => p.id), playerNames: players.map(p => p.name),
  identities: players.map(p => p.name), points: points.map(([x, y]) => ({ x, y })),
}
const oldSetup = { ...calibration, includeBallTracking: false, analysisSeconds: 50 }
const setup = {
  ...calibration, matchStart: 0, offset: 0, analysisSeconds: 60, includeBallTracking: true,
  identities: order.map(i => players[i].name),
}
const oldViewer = {
  version: 1, broadcastOffset: 31674, start: 10, end: 60, duration: 60, chunks: 1, chunkSeconds: 60,
  partial: false, includeBallTracking: false, ballEngine: null, racketEngine: null,
  sourceDimensions: [1920, 1080], inverseHomography: [[1,0,0],[0,1,0],[0,0,1]], coverage: [[10,60,1]],
  players: players.map((p, i) => ({ ...p, key: 'p' + i, team: Math.floor(i / 2) })),
  performance: Object.fromEntries(players.map((_, i) => ['p' + i, {
    observed_s: 20, distance_m: 15, max_speed_kmh: 12, average_speed_kmh: 3,
  }])),
}
const manifest = {
  ...oldViewer, broadcastOffset: 0, start: 0, includeBallTracking: true, ballEngine: 'ball', racketEngine: 'racket',
  movement: { version: 1, chunks: 1, timebase: 'source-video-seconds' },
  activity: { version: 1, duration: 0, timebase: 'source-video-seconds', windows: [] },
  scoutingAlignment: { version: 1, offsetSeconds: 0, method: 'source-video-seconds' },
}
const predecessor = {
  jobId: oldId, broadcastOffset: 31674, matchStart: 10, analysisSeconds: 50, clock: 'source-video-seconds',
  setupSHA256: predecessorHash(oldSetup), manifestSHA256: predecessorHash(oldViewer),
}
const local = { attemptId, receipt: '' }
const mediaETag = '"' + 'a'.repeat(32) + '"'
const report = {
  matchId: id, videoId, jobId, players, duration: 60, first: 12, runId: randomUUID(), digest: sha('packet'),
  file: { ...file, recording: 'broadcast', t: 11, order, points, includeBallTracking: true },
  sets: [{ a: 6, b: 0 }], points: 1, score: {}, stats: {},
  document: {
    setup: { processedVideoId: videoId, firstServer: 0, otherServer: 2, rule: 'star-point' },
    rallies: [{ id: randomUUID(), start: { time: 12 }, end: { time: 16 },
      point: { outcome: 'winner', player: 0, shot: 'volley' },
      touches: [{ player: 0, snapshot: { time: 14 } }] }],
  },
  evidence: { source: sha('video'), delivery: { local, mediaETag, parent: { digest: sha('prior') } } },
}

const files = new Map<string, Buffer>()
function prepare(changes: Record<string, unknown> = {}, viewer = manifest) {
  files.clear()
  const assets = Object.entries({ 'manifest.json': viewer, '000.json': { rows: [] }, 'movement-000.json': {} })
    .map(([file, value]) => {
      const bytes = Buffer.from(JSON.stringify(value))
      files.set(base + 'viewer/' + file, bytes)
      return { file, size: bytes.length, sha256: sha(bytes) }
    })
  const archive = Buffer.from('results')
  files.set(base + 'results.tar.gz', archive)
  const receipt = Buffer.from(JSON.stringify({
    version: 1, origin: 'mac-fast-lite-v1', matchId: id, jobId, videoId, attemptId, etag: mediaETag,
    bytes: file.size, sourceSHA256: report.evidence.source, trackSHA256: sha('track'), calibrationSHA256: sha('court'),
    archive: { sha256: sha(archive), size: archive.length }, viewer: { version: 1, assets }, setup,
    metrics: Object.fromEntries(players.map(p => [p.name, {}])), predecessor, ...changes,
  }))
  files.set(base + 'import.json', receipt)
  local.receipt = sha(receipt)
}
async function send(cmd: HeadObjectCommand | GetObjectCommand | ListObjectsV2Command) {
  if (cmd instanceof HeadObjectCommand) return { ContentLength: file.size, ETag: mediaETag }
  if (cmd instanceof ListObjectsV2Command)
    return { Contents: [...files].map(([Key, value]) => ({ Key, Size: value.length })) }
  const bytes = files.get(cmd.input.Key!)!
  return { ContentLength: bytes.length, Body: {
    transformToByteArray: () => bytes, transformToString: () => bytes.toString(),
  } }
}

const db = new PGlite()
let race: string | undefined
const query = vi.fn(async (sql: string, values?: unknown[]) => {
  if (sql === 'BEGIN' && race) await db.exec(race)
  return db.query(sql, values)
})
async function request(action = 'preview') {
  const origin = 'https://admin.padellabs.tech'
  const response = await POST(new Request(origin + '/?action=' + action, {
    method: 'POST', headers: { origin, 'x-ultra-digest': report.digest }, body: '{}',
  }), { params: Promise.resolve({ id }) })
  return response.status
}

beforeAll(async () => {
  await db.exec(`
    CREATE TABLE matches(id uuid primary key,status text,pair1_player1_id uuid,pair1_player2_id uuid,pair2_player1_id uuid,pair2_player2_id uuid);
    CREATE TABLE players(id uuid,name text);
    CREATE TABLE sets(match_id uuid,set_number int,pair1_games int,pair2_games int);
    CREATE TABLE match_video_uploads(id uuid primary key,match_id uuid,match_kind text,owner_user_id text,status text,object_key text,file_name text,byte_size bigint,duration_seconds float8,broadcast_offset float8,calibration_setup jsonb);
    CREATE TABLE lab_vision_jobs(id uuid primary key,video_id uuid references match_video_uploads(id),owner_user_id text,status text,stage text,attempt_id uuid,setup jsonb,result jsonb,updated_at timestamptz default now());
    CREATE TABLE lab_vision_annotations(job_id uuid,payload jsonb,created_at timestamptz,id uuid);
    CREATE TABLE lab_vision_annotation_alignments(job_id uuid,payload jsonb);
    CREATE TABLE operator_scouting_sessions(match_id uuid);
    CREATE TABLE operator_video_scouting_sessions(match_id uuid primary key,revision int,write_id uuid,document jsonb,score jsonb,stats jsonb,players jsonb,updated_by text,updated_at timestamptz,updated_by_user_id uuid,assigned_scouter_user_id uuid,creator_user_id uuid);
    CREATE TABLE operator_video_scouting_ultra_sources(match_id uuid primary key,run_id uuid,video_id uuid,job_id uuid,source_sha256 text,freeze_sha256 text,parent_sha256 text,archive_sha256 text,archive_gzip bytea,imported_by uuid);
  `)
  await db.query("INSERT INTO matches VALUES ($1,'finished',$2,$3,$4,$5)", [id, ...calibration.playerIds])
  await db.query('INSERT INTO sets VALUES ($1,1,6,0)', [id])
}, 15000)
afterAll(async () => { await db.close() })
beforeEach(async () => {
  prepare()
  race = undefined
  query.mockClear()
  await db.exec('TRUNCATE players,match_video_uploads,lab_vision_jobs,operator_scouting_sessions,operator_video_scouting_sessions,operator_video_scouting_ultra_sources')
  for (const p of players) await db.query('INSERT INTO players VALUES ($1,$2)', [p.id, p.name])
  await db.query("INSERT INTO match_video_uploads VALUES ($1,$2,'canonical',$3,'ready','video',$4,88,60,31674,$5)",
    [videoId, id, owner, file.name, calibration])
  await db.query("INSERT INTO lab_vision_jobs(id,video_id,owner_user_id,status,setup,result) VALUES ($1,$2,$3,'complete',$4,$5)",
    [oldId, videoId, owner, oldSetup, { viewer: { manifest: oldViewer } }])
})

describe('private full-video measurements on an existing upload', () => {
  it('links one full job and one scout while keeping the short job and broadcast clock intact', async () => {
    const original = () => db.query('SELECT * FROM lab_vision_jobs WHERE id=$1', [oldId])
    const before = await original()
    expect(await request()).toBe(200)
    expect(query.mock.calls.some(([sql]) => sql.includes('FOR UPDATE'))).toBe(false)
    expect(await request('publish')).toBe(200)
    expect(query.mock.calls.some(([sql]) => sql.includes('lab_vision_jobs WHERE video_id=$1 FOR UPDATE NOWAIT'))).toBe(true)
    expect((await original()).rows).toEqual(before.rows)
    expect((await db.query('SELECT broadcast_offset,calibration_setup FROM match_video_uploads')).rows)
      .toEqual([{ broadcast_offset: 31674, calibration_setup: calibration }])
    const saved = await db.query(`SELECT j.id,j.setup,j.status,j.result,s.document FROM lab_vision_jobs j
      JOIN operator_video_scouting_ultra_sources u ON u.job_id=j.id JOIN operator_video_scouting_sessions s USING(match_id)`)
    expect(saved.rows).toMatchObject([{ id: jobId, setup, status: 'complete', document: report.document,
      result: { imported: { predecessor }, review: { status: 'ready' }, shotMap: { data: {
        alignmentMethod: 'source-video-seconds', events: [{ time: 14 }],
      } } } }])
    expect(await request('publish')).toBe(409)
    expect((await db.query('SELECT id FROM lab_vision_jobs')).rows).toHaveLength(2)
  })

  const rename = (name: string, slot = 3) =>
    db.query('UPDATE players SET name=$1 WHERE id=$2', [name, players[slot].id])

  it('keeps the full frozen roster and the shorter directory name when both jobs confirm all four slots', async () => {
    await rename('Guillermo Collado')
    expect(await request()).toBe(200)
    expect(await request('publish')).toBe(200)
    expect((await db.query('SELECT players FROM operator_video_scouting_sessions')).rows).toEqual([{ players }])
    expect((await db.query('SELECT name FROM players WHERE id=$1', [players[3].id])).rows)
      .toEqual([{ name: 'Guillermo Collado' }])
    expect((await db.query("SELECT setup FROM lab_vision_jobs ORDER BY (setup->>'analysisSeconds')::int")).rows)
      .toEqual([{ setup: oldSetup }, { setup }])
    expect(await request('publish')).toBe(409)
  })

  it('requires the verified original job even if every ID and the new job agree', async () => {
    await rename('Guillermo Collado')
    await db.exec('DELETE FROM lab_vision_jobs; UPDATE match_video_uploads SET broadcast_offset=0')
    prepare({ predecessor: undefined })
    expect(await request()).toBe(409)
    expect(await request('publish')).toBe(409)
    expect((await db.query('SELECT * FROM operator_video_scouting_sessions')).rows).toHaveLength(0)
  })

  it('refuses partial words, spelling changes, initials, other names and a second shortened name', async () => {
    for (const name of ['Guillermo', 'Guillermo Collad', 'Guillermo Colladó', 'G. Collado', 'Guillermo Losada',
      'Guillermo Collado ', 'guillermo collado', 'Guillermo Collado Perez', 'Arturo Coello']) {
      await rename(name)
      expect(await request()).toBe(409)
    }
    await rename('Guillermo Collado')
    await rename('Arturo Coello', 0)
    expect(await request('publish')).toBe(409)
    expect((await db.query('SELECT * FROM operator_video_scouting_sessions')).rows).toHaveLength(0)
  })

  it('refuses a short display name shared by two players on this court', async () => {
    await rename('Ana Perez', 1)
    expect(await request('publish')).toBe(409)
  })

  it('rejects a shorter directory name if either tracking roster has drifted', async () => {
    await rename('Guillermo Collado')
    const names = [...setup.playerNames.slice(0, 3), 'Guillermo Collado']
    const changed = { playerNames: names, identities: names }
    const viewer = { ...manifest, players: manifest.players.map((p, i) => ({ ...p, name: names[i] })) }
    prepare({ setup: { ...setup, ...changed }, metrics: Object.fromEntries(names.map(n => [n, {}])) }, viewer)
    expect(await request()).toBe(409)
    const prior = { ...oldSetup, ...changed }
    await db.query('UPDATE lab_vision_jobs SET setup=$1', [prior])
    await db.query('UPDATE match_video_uploads SET calibration_setup=$1', [{ ...calibration, ...changed }])
    prepare({ predecessor: { ...predecessor, setupSHA256: predecessorHash(prior) } })
    expect(await request('publish')).toBe(409)
  })

  it.each([
    "UPDATE players SET name='Guillermo Other' WHERE name='Guillermo Collado'",
    'UPDATE matches SET pair2_player1_id=pair2_player2_id,pair2_player2_id=pair2_player1_id',
    'UPDATE matches SET pair2_player2_id=pair2_player1_id',
    'UPDATE matches SET pair2_player2_id=gen_random_uuid()',
    "UPDATE players SET id=gen_random_uuid() WHERE name='Guillermo Collado'; UPDATE matches SET pair2_player2_id=(SELECT id FROM players WHERE name='Guillermo Collado')",
    'UPDATE sets SET pair2_games=1',
  ])('rechecks all names, slots and sets before saving a shorter name after %s', async mutation => {
    await rename('Guillermo Collado')
    expect(await request()).toBe(200)
    race = mutation
    expect(await request('publish')).toBe(409)
    expect((await db.query('SELECT * FROM operator_video_scouting_sessions')).rows).toHaveLength(0)
    expect((await db.query('SELECT id FROM lab_vision_jobs')).rows).toEqual([{ id: oldId }])
    await db.query('UPDATE matches SET pair2_player1_id=$1,pair2_player2_id=$2', calibration.playerIds.slice(2))
    await db.exec('UPDATE sets SET pair2_games=0')
  })

  it('rejects missing or inconsistent private evidence and partial or unexpected inventory', async () => {
    local.receipt = sha('changed')
    expect(await request()).toBe(409)
    for (const change of [
      { predecessor: undefined }, { predecessor: null }, { matchId: randomUUID() }, { videoId: randomUUID() },
      ...[{ jobId }, { matchStart: 9 }, { analysisSeconds: 51 }, { broadcastOffset: 0 },
        { clock: 'broadcast' }, { setupSHA256: sha('other') }, { manifestSHA256: sha('other') }]
        .map(fields => ({ predecessor: { ...predecessor, ...fields } })),
    ]) {
      prepare(change)
      expect(await request()).toBe(409)
    }
    prepare({}, { ...manifest, scoutingAlignment: { ...manifest.scoutingAlignment, offsetSeconds: 31674 } })
    expect(await request()).toBe(409)
    prepare()
    files.set(base + 'unlisted', Buffer.alloc(1))
    expect(await request()).toBe(409)
    files.delete(base + 'unlisted')
    files.delete(base + 'viewer/movement-000.json')
    expect(await request()).toBe(409)
  })

  it('refuses existing engines or a different roster even when the changed job is pinned', async () => {
    for (const viewer of [{ ...oldViewer, ballEngine: 'ball' }, { ...oldViewer, racketEngine: 'racket' }]) {
      await db.query('UPDATE lab_vision_jobs SET result=$1', [{ viewer: { manifest: viewer } }])
      prepare({ predecessor: { ...predecessor, manifestSHA256: predecessorHash(viewer) } })
      expect(await request()).toBe(409)
    }
    const changed = { ...oldSetup, playerIds: [...oldSetup.playerIds].reverse() }
    await db.query('UPDATE lab_vision_jobs SET setup=$1,result=$2', [changed, { viewer: { manifest: oldViewer } }])
    await db.query('UPDATE match_video_uploads SET calibration_setup=$1', [{ ...calibration, playerIds: changed.playerIds }])
    prepare({ predecessor: { ...predecessor, setupSHA256: predecessorHash(changed) } })
    expect(await request()).toBe(409)
  })

  it('rolls back the new scout when the new job ID is already in use', async () => {
    await db.query("INSERT INTO lab_vision_jobs(id,video_id,status) VALUES ($1,$2,'failed')", [jobId, videoId])
    expect(await request('publish')).toBe(409)
    expect((await db.query('SELECT * FROM operator_video_scouting_sessions')).rows).toHaveLength(0)
    expect((await db.query('SELECT * FROM operator_video_scouting_ultra_sources')).rows).toHaveLength(0)
    expect((await db.query('SELECT status FROM lab_vision_jobs WHERE id=$1', [jobId])).rows).toEqual([{ status: 'failed' }])
  })

  it.each(['queued', 'running', 'complete'])('rolls back when a %s job appears after preflight', async status => {
    race = `INSERT INTO lab_vision_jobs(id,video_id,status) SELECT gen_random_uuid(),video_id,'${status}' FROM lab_vision_jobs`
    expect(await request('publish')).toBe(409)
    expect((await db.query('SELECT * FROM operator_video_scouting_sessions')).rows).toHaveLength(0)
  })

  it.each([
    "UPDATE lab_vision_jobs SET owner_user_id='other'",
    "UPDATE lab_vision_jobs SET status='failed'",
    "UPDATE lab_vision_jobs SET result=jsonb_set(result,'{viewer,manifest,ballEngine}','true')",
    'UPDATE match_video_uploads SET broadcast_offset=0',
    "UPDATE match_video_uploads SET calibration_setup=jsonb_set(calibration_setup,'{offset}','0')",
    'INSERT INTO operator_video_scouting_ultra_sources(match_id) SELECT id FROM matches',
    'INSERT INTO operator_scouting_sessions(match_id) SELECT id FROM matches',
  ])('rechecks the locked predecessor after %s', async mutation => {
    race = mutation
    expect(await request('publish')).toBe(409)
    expect((await db.query('SELECT * FROM operator_video_scouting_sessions')).rows).toHaveLength(0)
  })

  it('preserves ordinary zero-offset imports with no predecessor', async () => {
    await db.exec('DELETE FROM lab_vision_jobs; UPDATE match_video_uploads SET broadcast_offset=0')
    expect(await request()).toBe(409)
    prepare({ predecessor: undefined })
    expect(await request('publish')).toBe(200)
    expect((await db.query('SELECT id FROM lab_vision_jobs')).rows).toEqual([{ id: jobId }])
  })
})


// All tests above still take the first-publication branch. Only these cases
// configure a synthetic pinned parent; real signature replay has its own suite.
describe('revision of an existing official video scout', () => {
  const snapshot = async () => (await db.query<{snapshot:string}>(
    'SELECT to_jsonb(s)::text AS snapshot FROM operator_video_scouting_sessions s'
  )).rows[0].snapshot
  let original: string
  beforeEach(async () => {
    await db.query(`INSERT INTO operator_video_scouting_sessions
      (match_id, revision, write_id, document, score, stats, players, updated_by, updated_at,
       creator_user_id, assigned_scouter_user_id, updated_by_user_id)
      VALUES ($1,17,$2,'{"rallies":[],"cancelled":[1]}','{"old":true}','{}',$3,'author',now(),$4,$4,$4)`,
      [id, randomUUID(), JSON.stringify(players), owner])
    original = await snapshot()
    const target = {revision:17, sessionSHA256:sha(original),videoId,
      calibrationSHA256:predecessorHash(calibration),predecessor}
    Object.assign(targets,{[id]:target})
    Object.assign(report.evidence, {chart:{officeReview:{},officeApproval:{}},
      delivery:{local,mediaETag,protectedParent:structuredClone(target)}})
    return () => {
      Reflect.deleteProperty(targets,id)
      Reflect.deleteProperty(report.evidence,'chart')
      report.evidence.delivery = {local,mediaETag,parent:{digest:sha('prior')}}
    }
  })
  it('previews read-only, archives every original column, keeps one active report and refuses repeat writes',async()=>{
    expect(await request('publish')).toBe(400)
    expect(await request('preview-revision')).toBe(200)
    expect(await snapshot()).toBe(original)
    expect(await request('publish-revision')).toBe(200)
    const row=(await db.query<{archive_gzip:Uint8Array;archive_sha256:string}>(
      'SELECT archive_gzip,archive_sha256 FROM operator_video_scouting_ultra_sources')).rows[0]
    const bytes=Buffer.from(row.archive_gzip)
    expect(recoverOriginal(id,bytes,row.archive_sha256)).toBe(original)
    const restored=await db.query<{snapshot:string}>(
      'select to_jsonb(jsonb_populate_record(null::operator_video_scouting_sessions,$1::jsonb))::text AS snapshot',[original])
    expect(restored.rows[0].snapshot).toBe(original)
    expect(JSON.parse(await snapshot())).toMatchObject({revision:18,write_id:report.runId,creator_user_id:owner})
    expect((await db.query('SELECT * FROM operator_video_scouting_sessions')).rows).toHaveLength(1)
    expect((await db.query('SELECT * FROM lab_vision_jobs')).rows).toHaveLength(2)
    expect(await request('publish-revision')).toBe(409)
    bytes[1]^=1
    expect(()=>recoverOriginal(id,bytes,row.archive_sha256)).toThrow()
  })
  it.each([
    `UPDATE operator_video_scouting_sessions SET stats='{"newer":true}'`,
    'UPDATE operator_video_scouting_sessions SET revision=18',
    'UPDATE operator_video_scouting_sessions SET assigned_scouter_user_id=NULL',
    "UPDATE match_video_uploads SET calibration_setup='{}'",
    "UPDATE lab_vision_jobs SET setup=jsonb_set(setup,'{offset}','21')",
    'INSERT INTO operator_scouting_sessions SELECT id FROM matches',
  ])('refuses a concurrent change %s',async change=>{
    race=change
    expect(await request('publish-revision')).toBe(409)
    expect((await db.query('SELECT * FROM operator_video_scouting_ultra_sources')).rows).toHaveLength(0)
    expect((await db.query('SELECT * FROM lab_vision_jobs')).rows).toHaveLength(1)
  })
  it('requires explicit eligibility and signed review',async()=>{
    Reflect.deleteProperty(targets,id)
    expect(await request('publish-revision')).toBe(400)
    expect(await snapshot()).toBe(original)
  })
  it('requires signed office evidence',async()=>{
    Reflect.deleteProperty(report.evidence,'chart')
    expect(await request('publish-revision')).toBe(400)
    expect(await snapshot()).toBe(original)
  })
  it('rolls back both scout and tracking if archiving fails',async()=>{
    await db.exec("ALTER TABLE operator_video_scouting_ultra_sources ADD CONSTRAINT fail_archive CHECK (false)")
    try {
      expect(await request('publish-revision')).toBe(503)
      expect(await snapshot()).toBe(original)
      expect((await db.query('SELECT * FROM lab_vision_jobs')).rows).toHaveLength(1)
    } finally {await db.exec('ALTER TABLE operator_video_scouting_ultra_sources DROP CONSTRAINT fail_archive')}
  })
})
