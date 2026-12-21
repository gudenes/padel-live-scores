import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { batch, change } from '../src/lib/shot-library'
import { importShots, listShots, reviewShot } from '../src/lib/shot-library-sql'
import {
  GET,
  POST,
  PATCH,
  PUT,
} from '../src/app/api/internal/shot-library/route'

const auth = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('@/lib/db', () => ({ pgPool: () => db }))
vi.mock('@/lib/rate-limit', () => ({ check: () => ({ allowed: true }) }))
const db = new PGlite()
const example = {
  id: 'EX001',
  shot: 'Forehand',
  source: 'abcde123456',
  side: 'forehand',
  hand: 'right',
  view: 'Front',
  scope: 'Full body',
  cue: 'Track the hitting hand.',
  proposal: 'Poor',
  evidenceType: 'Lesson',
  start: 2,
  end: 6,
  times: [2.1, 3, 4, 5, 5.9],
  poses: Array(5).fill(Array(17).fill(null)),
  values: Array(5).fill([null, 170, 1, null]),
}
const pack = { schema: 'vision.shots.1', clips: [example] }
const update = {
  id: example.id,
  revision: 1,
  review: {
    grade: 'Average',
    status: 'Reviewed',
    notes: 'Good turn, hand hidden.',
  },
}
const req = (
  method: string,
  body?: unknown,
  origin = 'http://localhost:3004',
) =>
  new Request('http://localhost:3004/api/internal/shot-library', {
    method,
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
beforeAll(async () => {
  await db.exec('create role anon; create role authenticated;')
  await db.exec(
    readFileSync(
      '../../supabase/migrations/20261221130000_vision_shot_library.sql',
      'utf8',
    ),
  )
  await db.exec(
    readFileSync(
      '../../supabase/migrations/20261221153000_vision_shot_extraction.sql',
      'utf8',
    ),
  )
}, 60000)
afterAll(async () => {
  await db.close()
})
describe('Shot library', () => {
  it('rejects duplicate IDs, fake approvals, URLs, missing phases and out-of-order anchors', () => {
    expect(batch.safeParse(pack).success).toBe(true)
    expect(
      batch.safeParse({ ...pack, clips: [example, example] }).success,
    ).toBe(false)
    for (const extras of [
      { review: update.review },
      { source: 'https://example.org' },
      { times: [2, 4, 3, 5, 6] },
      { poses: [] },
    ])
      expect(
        batch.safeParse({ ...pack, clips: [{ ...example, ...extras }] })
          .success,
      ).toBe(false)
    expect(
      change.safeParse({ ...update, review: { ...update.review, notes: '' } })
        .success,
    ).toBe(false)
  })
  it('requires an administrator and checks the write origin', async () => {
    auth.mockResolvedValue({ user: { id: 'staff', isOperator: false } })
    expect((await GET(req('GET'))).status).toBe(403)
    expect((await PUT(req('PUT', {}))).status).toBe(403)
    expect((await POST(req('POST', pack))).status).toBe(403)
    auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
    expect(
      (await PATCH(req('PATCH', update, 'https://example.org'))).status,
    ).toBe(403)
    expect((await POST(req('POST', {}))).status).toBe(400)
  })
  it('keeps proposals separate and prevents lost updates', async () => {
    auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
    expect(await (await POST(req('POST', pack))).json()).toEqual({
      inserted: 1,
    })
    expect((await PATCH(req('PATCH', update))).status).toBe(200)
    expect((await PATCH(req('PATCH', update))).status).toBe(409)
    expect(await (await POST(req('POST', pack))).json()).toEqual({
      inserted: 0,
    })
    const data = await (await GET(req('GET'))).json()
    expect(data.items[0].review).toEqual(update.review)
    expect(data.items[0].evidence.proposal).toBe('Poor')
    expect(
      (await db.query('select reviewer from public.vision_shot_review_log'))
        .rows,
    ).toEqual([{ reviewer: 'operator' }])
  })
  it('blocks grading held clips and denies customer roles', async () => {
    await db.query(importShots, [
      JSON.stringify([{ ...example, id: 'held', scope: 'Hold' }]),
      'operator',
    ])
    expect(
      (
        await db.query(reviewShot, [
          'held',
          1,
          JSON.stringify(update.review),
          'operator',
        ])
      ).rows,
    ).toHaveLength(0)
    await db.exec('set role authenticated')
    try {
      await expect(db.query(listShots)).rejects.toThrow(/permission denied/)
    } finally {
      await db.exec('reset role')
    }
  })
})

import {
  GET as media,
  POST as upload,
} from '../src/app/api/internal/shot-library/media/route'
const send = vi.hoisted(() => vi.fn())
vi.mock('@/lib/match-video-storage', () => ({
  videoStorage: () => ({ client: { send }, Bucket: 'test' }),
}))
const asset = (
  route: string,
  bytes?: Buffer,
  origin = 'http://localhost:3004',
  range = '',
) =>
  new Request(
    'http://localhost:3004/api/internal/shot-library/media?' + route,
    {
      method: bytes ? 'POST' : 'GET',
      headers: {
        origin,
        'content-type': 'video/mp4',
        ...(range ? { range } : {}),
      },
      body: bytes ? new Uint8Array(bytes) : undefined,
    },
  )
function box(kind: string, data: Buffer) {
  const b = Buffer.alloc(8)
  b.writeUInt32BE(data.length + 8)
  b.write(kind, 4)
  return Buffer.concat([b, data])
}
function movie(length: number) {
  const header = Buffer.alloc(48)
  header.writeUInt32BE(1000, 12)
  header.writeUInt32BE(1000 * length, 16)
  return Buffer.concat([
    box('ftyp', Buffer.from('isom')),
    box('moov', box('mvhd', header)),
    box('mdat', Buffer.from('sample')),
  ])
}
describe('Clip management', () => {
  it('logs edited measurements, keeps the original and validates timing and grades', async () => {
    auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
    const initial = {
      ...example,
      id: 'MEASURE',
      poses: Array(5).fill(Array(17).fill([0.5, 0.4])),
    }
    await POST(req('POST', { ...pack, clips: [initial] }))
    const { shot, hand, side, view, cue, proposal } = example
    const patch = {
      ...update,
      id: 'MEASURE',
      edits: {
        shot,
        hand,
        side,
        view,
        cue,
        proposal,
        times: [2.1, 3, 4.2, 5, 5.9],
        values: Array(5).fill([null, 120, 1, null]),
      },
    }
    expect(
      (
        await PATCH(
          req('PATCH', {
            ...patch,
            edits: { ...patch.edits, times: [1, 3, 4, 5, 5.9] },
          }),
        )
      ).status,
    ).toBe(400)
    expect((await PATCH(req('PATCH', patch))).status).toBe(200)
    expect((await PATCH(req('PATCH', patch))).status).toBe(409)
    const data = await (
      await GET(
        new Request(
          'http://localhost:3004/api/internal/shot-library?id=MEASURE',
        ),
      )
    ).json()
    expect(data.original).toEqual(initial)
    expect(data.evidence.poses[2]).toEqual(Array(17).fill(null))
    expect(data.evidence.poses[1][0]).toEqual([0.5, 0.4])
    expect(data.history[0].evidence.values[2][1]).toBe(120)
    expect(data.history[0].review.grade).toBe('Average')
  })
  it('protects media reads, rejects invalid clips and prevents replacement', async () => {
    const route = 'id=UP1&shot=Smash&hand=right&side=forehand&view=Front'
    auth.mockResolvedValue({ user: { id: 'viewer', isOperator: false } })
    expect((await media(asset('id=UP1&kind=video'))).status).toBe(403)
    expect((await upload(asset(route, movie(4)))).status).toBe(403)
    auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
    expect(
      (await upload(asset(route, movie(4), 'https://other.invalid'))).status,
    ).toBe(403)
    expect((await upload(asset(route, Buffer.from('text')))).status).toBe(400)
    expect((await upload(asset(route, movie(40)))).status).toBe(400)
    expect((await media(asset('id=UP1&kind=constructor'))).status).toBe(400)
    expect(send).not.toHaveBeenCalled()
    expect(
      (await (await upload(asset(route, movie(4)))).json()).analysis.state,
    ).toBe('Queued')
    expect((await upload(asset(route, movie(4)))).status).toBe(409)
    expect((await media(asset('id=UP1&kind=track'))).status).toBe(404)
    expect(
      (await media(asset('id=UP1&kind=video', undefined, undefined, 'garbage')))
        .status,
    ).toBe(416)
    send.mockResolvedValueOnce({
      Body: { transformToWebStream: () => new Response('aaa').body },
      ContentLength: 3,
      ContentRange: 'bytes 0-2/30',
    })
    const part = await media(
      asset('id=UP1&kind=video', undefined, undefined, 'bytes=0-2'),
    )
    expect(part.status).toBe(206)
    expect(part.headers.get('Content-Range')).toBe('bytes 0-2/30')
    expect(await part.text()).toBe('aaa')
    expect(send.mock.calls[0][0].input.Key).toEqual(
      send.mock.calls[1][0].input.Key,
    )
  })
  it('accepts a matching video only once for a metadata-only reference', async () => {
    auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
    await POST(req('POST', { ...pack, clips: [{ ...example, id: 'ATT' }] }))
    const route = 'id=ATT&revision=1'
    expect((await upload(asset(route, movie(5)))).status).toBe(400)
    expect(
      (await (await upload(asset(route, movie(4)))).json()).analysis.state,
    ).toBe('Queued')
    expect((await upload(asset(route, movie(4)))).status).toBe(409)
  })
})

import { readAnalysis, runNext } from '../src/lib/shot-library-extraction'
import { loadShot, claimShot, failShot } from '../src/lib/shot-library-sql'
import { randomUUID } from 'node:crypto'
import { corrections, type Details } from '../src/lib/shot-library'

function fixture(shot: string) {
  const form = new FormData()
  const frames_data = Array.from({ length: 20 }, (_, i) => ({
    local_s: i / 5,
    pose: Array(17).fill([i / 20, 0.4]),
    values: [0.3, 154, 1, 122],
  }))
  const markers = [1, 4, 10, 14, 18].map((i) => frames_data[i])
  const data = {
    frames: 20,
    rate: 5,
    warnings: [],
    times: markers.map((m) => m.local_s),
    poses: markers.map((m) => m.pose),
    values: markers.map((m) => m.values),
  }
  for (const [name, value] of Object.entries({
    'result.json': data,
    'track.json': { shot, hand: 'right', frames_data },
    'poster.webp': 'poster',
    'overlay.mp4': 'overlay',
  }))
    form.append(name, new Blob([JSON.stringify(value)]), name)
  return new Response(form)
}
const details = async (id: string) =>
  (await db.query<Details>(loadShot, [id])).rows[0]
it('processes new uploads and matching attachments, protects corrections and preserves imported references', async () => {
  auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
  await db.exec(
    "delete from public.vision_shot_library where id in ('UP1','ATT')",
  )
  const fresh = 'id=FRESH&shot=Smash&hand=right&side=forehand&view=Front'
  await upload(asset(fresh, movie(4)))
  await POST(req('POST', { ...pack, clips: [{ ...example, id: 'LINK' }] }))
  await upload(asset('id=LINK&revision=1', movie(4)))
  expect((await PATCH(req('PATCH', { ...update, id: 'FRESH' }))).status).toBe(
    409,
  )
  send.mockReset().mockResolvedValue({
    ContentLength: 3,
    Body: { transformToByteArray: async () => new Uint8Array(3) },
  })
  const fetcher = vi.fn(async (url: string) =>
    fixture(new URL(url).searchParams.get('shot')!),
  )
  vi.stubEnv('VISION_SHOT_KEY', 'local-test')
  vi.stubGlobal('fetch', fetcher)
  try {
    expect(await runNext()).toBe(true)
    expect(await runNext()).toBe(true)
    expect(await runNext()).toBe(false)
    const d = await details('FRESH')
    expect(d.analysis?.state).toBe('Ready')
    expect(d.review.status).toBe('Pending')
    expect(d.original).toEqual(d.evidence)
    expect(d.evidence.times[2]).toBe(2)
    expect(d.evidence.values[2]).toEqual([0.3, 154, 1, 122])
    expect(d.bundle).toBe(true)
    expect(d.samples).toHaveLength(20)
    expect(send.mock.calls).toHaveLength(8)
    const linked = await details('LINK')
    expect(linked.evidence).toEqual({ ...example, id: 'LINK' })
    expect(linked.suggestion?.times).toEqual([2.2, 2.8, 4, 4.8, 5.6])
    const edits = corrections.parse(
      Object.fromEntries(
        Object.keys(corrections.shape).map((k) => [
          k,
          d.evidence[k as keyof typeof d.evidence],
        ]),
      ),
    )
    edits.times[2] = 2.2
    expect(
      (
        await PATCH(
          req('PATCH', { ...update, id: 'FRESH', revision: 2, edits }),
        )
      ).status,
    ).toBe(200)
    expect((await details('FRESH')).evidence.poses[2][0]).toEqual([0.55, 0.4])
  } finally {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})
it('recovers interrupted jobs, rejects stale claims, reports unusable crops and supports retry', async () => {
  auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
  await db.exec(
    "delete from public.vision_shot_library where id in ('UP1','ATT')",
  )
  const route = 'id=MISS&shot=Smash&hand=right&side=forehand&view=Front'
  await upload(asset(route, movie(4)))
  const token = randomUUID()
  await db.query(claimShot, [token])
  expect((await db.query(claimShot, [randomUUID()])).rows).toHaveLength(0)
  await db.exec(
    "update public.vision_shot_library set analysis_due=now() where id='MISS'",
  )
  send.mockResolvedValue({
    ContentLength: 3,
    Body: { transformToByteArray: async () => new Uint8Array(3) },
  })
  vi.stubGlobal('fetch', async () =>
    Response.json({ error: 'No swing' }, { status: 422 }),
  )
  vi.stubEnv('VISION_SHOT_KEY', 'local-test')
  try {
    expect(await runNext()).toBe(true)
    await db.query(failShot, [
      'MISS',
      token,
      JSON.stringify({ state: 'Queued' }),
    ])
    expect((await details('MISS')).analysis).toMatchObject({
      state: 'Failed',
      attempt: 2,
      message: 'No swing',
    })
  } finally {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
  const retry = { id: 'MISS', revision: 1 }
  expect((await PUT(req('PUT', retry))).status).toBe(200)
  expect((await PUT(req('PUT', retry))).status).toBe(409)
  expect((await details('MISS')).analysis).toEqual({
    mode: 'new',
    attempt: 0,
    state: 'Queued',
  })
})

it('keeps masked joints out of both automatic phases and retimed measurements', async () => {
  const source = batch.parse(pack).clips[0]
  const data = await readAnalysis(fixture('Forehand'), {
    ...source,
    scope: 'Upper body',
  })
  expect(data.suggestion.values[2]).toEqual([0.3, null, null, 122])
  expect(data.samples[2].pose[14]).toBeNull()
  expect(data.samples[0].values[1]).toBeNull()
  const lower = await readAnalysis(fixture('Forehand'), {
    ...source,
    scope: 'Lower body',
  })
  expect(lower.suggestion.values[2]).toEqual([null, 154, 1, null])
  expect(lower.samples[4].pose[10]).toBeNull()
})

import {
  captureOptions,
  contact,
  libraryContact,
  libraryShots,
  fixedSide,
} from '../src/lib/vision-taxonomy'
import { parseAnnotation } from '../src/lib/lab-vision/annotations'
it('preserves one canonical shot identity across Vision capture, Lab and reference edits', () => {
  const choices = captureOptions()
  expect(new Set(choices.map((c) => c.id)).size).toBe(choices.length)
  for (const shot of libraryShots) {
    for (const side of ['forehand', 'backhand']) {
      if (fixedSide(shot) && fixedSide(shot) !== side) continue
      const c = libraryContact({ shot, side })
      expect(choices.find((o) => o.id === c.id)).toEqual(c)
      const lab = parseAnnotation(
        {
          ...c,
          kind: 'Shot contact',
          player: '',
          direction: 'Unknown',
          time: 1,
          start: 0,
          end: 2,
          status: 'needs_review',
          notes: '',
        },
        3,
        [],
      )
      expect(lab.classification).toEqual(c)
    }
  }
  expect(contact('Lob', 'Backhand').id).not.toEqual(
    contact('Lob', 'Forehand').id,
  )
  expect(
    libraryContact({ shot: 'Return of serve', side: 'forehand' }).shot,
  ).toBe('Unknown')
  expect(
    libraryContact({ shot: 'Back wall · forehand', side: 'forehand' }).shot,
  ).toBe('Unknown')
  expect(contact('Lob', 'Backhand', 'Return of serve').id).toBe(
    'return.lob.backhand',
  )
})
it('keeps reference roles separate from grades, rejects contradictory sides and prevents gold holds', async () => {
  auth.mockResolvedValue({ user: { id: 'operator', isOperator: true } })
  for (const change of [
    { referenceRole: 'Gold reference', scope: 'Hold' },
    { side: 'backhand' },
    { referenceRole: 'Approved' },
  ]) {
    expect(
      batch.safeParse({ ...pack, clips: [{ ...example, ...change }] }).success,
    ).toBe(false)
  }
  const ref = { ...example, id: 'Teach', referenceRole: 'Error' }
  expect((await POST(req('POST', { ...pack, clips: [ref] }))).status).toBe(200)
  const review = {
    status: 'Pending',
    grade: 'Unrated',
    notes: 'Rewatched the correction',
  }
  const edits = corrections.parse(
    Object.fromEntries(
      Object.keys(corrections.shape).map((k) => [
        k,
        ref[k as keyof typeof ref],
      ]),
    ),
  )
  const changed = await PATCH(
    req('PATCH', {
      id: 'Teach',
      revision: 1,
      review,
      edits: { ...edits, referenceRole: 'Correction' },
    }),
  )
  expect(await changed.json()).toMatchObject({
    classification: { id: 'groundstroke.forehand' },
    review,
    evidence: { referenceRole: 'Correction' },
  })
  expect((await details('Teach')).original.referenceRole).toBe('Error')
})
