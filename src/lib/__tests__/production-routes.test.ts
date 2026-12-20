import { NextRequest } from 'next/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), fetchDay: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ createServerClient: () => m, createServiceClient: () => m }))
vi.mock('@/lib/fip-scraper', () => ({ fetchOopDay: m.fetchDay }))
import { GET as monitor } from '@/app/api/cron/oop-monitor/route'
import { GET as score } from '@/app/api/cron/quality-scores/route'
import { POST as record } from '@/app/api/feed/impressions/route'
import { GET as enrollment } from '@/app/api/player/[id]/next-enrollment/route'

const id = '00000000-0000-4000-8000-000000000001'
const request = () => new NextRequest('https://example.test/', { headers: { authorization: 'Bearer test' } })
const post = (items: unknown[]) =>
  record(
    new NextRequest('https://example.test/', {
      method: 'POST',
      body: JSON.stringify({ items }),
    })
  )

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('CRON_SECRET', 'test')
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

it('skips expired events without external calls', async () => {
  expect(await (await monitor(request())).json()).toMatchObject({ monitored: 0, totalChanges: 0 })
  expect(m.fetchDay).not.toHaveBeenCalled()
  expect(m.from).not.toHaveBeenCalled()
})

it('handles a missing initial state and surfaces failed writes without reporting a change', async () => {
  vi.setSystemTime(new Date('2026-04-12T12:00:00Z'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const insert = vi
    .fn()
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ error: { code: '23502' } })
  const q = {
    select: () => q,
    eq: () => q,
    filter: () => q,
    order: () => q,
    limit: () => q,
    maybeSingle: async () => ({ data: null, error: null }),
    insert,
  }
  m.from.mockReturnValue(q)
  const match = { team1: [], team2: [], scheduleLabel: '12:00' }
  m.fetchDay
    .mockResolvedValueOnce({ matches: [match] })
    .mockResolvedValueOnce({ matches: [match] })
    .mockResolvedValue({ matches: [] })
  const res = await monitor(request())
  expect(res.status).toBe(502)
  expect(await res.json()).toMatchObject({ totalChanges: 1, failedDays: 1 })
  expect(insert.mock.calls[0][0]).toMatchObject({ started_at: new Date().toISOString() })
})

it('rejects invalid batches and writes both types atomically', async () => {
  expect((await post([{ type: 'video', id: 'invalid' }])).status).toBe(400)
  expect((await post(Array(51).fill({ type: 'article', id }))).status).toBe(400)
  expect(m.rpc).not.toHaveBeenCalled()
  m.rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { code: 'failure' } })
  const items = [
    { type: 'article', id },
    { type: 'video', id },
  ]
  expect((await post(items)).status).toBe(200)
  expect(m.rpc).toHaveBeenCalledWith('record_feed_impressions', { article_ids: [id], highlight_ids: [id] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect((await post(items)).status).toBe(503)
})

it('protects scoring, batches changes and reports write errors', async () => {
  expect((await score(new NextRequest('https://example.test'))).status).toBe(401)
  const q = {
    select: () => q,
    eq: () => q,
    gte: async () => ({ data: [{ id, title: 'short', quality_score: 1 }], error: null }),
  }
  m.from.mockReturnValue(q)
  m.rpc.mockResolvedValueOnce({ data: 1, error: null }).mockResolvedValueOnce({ error: { code: 'failure' } })
  expect(await (await score(request())).json()).toMatchObject({ ok: true, articles_scored: 1 })
  expect(m.rpc).toHaveBeenCalledWith('apply_article_scores', { scores: [{ id, quality_score: 0.8 }] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect((await score(request())).status).toBe(500)
})

it('reads tournament details only for the matching enrollment', async () => {
  const params = Promise.resolve({ id })
  const player = { fip_id: 'P1', normalized_name: 'lee' }
  const tournament = { id, starts_at: '2026-12-21', ends_at: '2026-12-22', name: 'Open' }
  const byId = vi.fn().mockResolvedValue({ data: [tournament] })
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: player }), in: byId }
  m.from.mockReturnValue(q)
  m.rpc.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({
    data: [
      {
        tournament_id: id,
        category: 'men',
        scrape_job_id: id,
        fip_id: 'P1',
        name: 'Lee',
        captured_at: '2026-12-19',
        partner_name: 'Sam',
        draw_type: 'main_draw',
        seed: 2,
      },
    ],
  })
  expect(await (await enrollment(request(), { params })).json()).toEqual({ enrollment: null })
  expect(byId).not.toHaveBeenCalled()
  expect(await (await enrollment(request(), { params })).json()).toMatchObject({
    enrollment: { tournamentId: id, partnerName: 'Sam', seed: 2 },
  })
  expect(byId).toHaveBeenCalledWith('id', [id])
})
