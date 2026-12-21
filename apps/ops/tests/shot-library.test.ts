import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { batch, change } from '../src/lib/shot-library'
import { importShots, listShots, reviewShot } from '../src/lib/shot-library-sql'
import { GET, POST, PATCH } from '../src/app/api/internal/shot-library/route'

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
    expect((await upload(asset(route, movie(4)))).status).toBe(201)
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
    expect((await upload(asset(route, movie(4)))).status).toBe(201)
    expect((await upload(asset(route, movie(4)))).status).toBe(409)
  })
})
