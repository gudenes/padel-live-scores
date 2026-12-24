// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { createElement } from 'react'
import { render, cleanup, screen, fireEvent } from '@testing-library/react'
import ResearchReport from '@/app/(scouting)/scouting/[id]/report/ResearchReport'
import type { Study } from '@/lib/lab-vision/ultra/research'
const players = ['One', 'Two', 'Three', 'Four']
const data = {
  s: {
    id: 'match',
    digest: 'digest',
    event: 'Cup',
    round: 'Final',
    points: 2,
    contacts: 2,
    held: [2],
    sets: [{ a: 6, b: 4 }],
    freeze: 'receipt',
  },
  events: [],
  players,
  tag: 'empty',
  operator: true,
  clips: { 2: '/clip.mp4' },
  stoppages: [],
  reviews: {},
  points: [1, 2].map((n) => ({
    n,
    server: 0,
    winner: 'a',
    outcome: 'winner',
    hits: [{ player: 0, t: n, shot: 'smash', pending: n === 2, order: [0, 1, 2, 3], labels: {} }],
    start: n,
    end: n + 1,
    changes: [],
    reason: 'Video review',
  })),
} as unknown as Study
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('keeps decisions separate from the frozen chart and permits reopening', async () => {
  const fetch = vi.fn(async (_url: string, opts: RequestInit) =>
    Response.json({ tag: 'next', event: { ...JSON.parse(String(opts.body)), time: '2026-12-24T08:00:00Z' } }),
  )
  vi.stubGlobal('fetch', fetch)
  render(createElement(ResearchReport, { data }))
  expect(screen.getByText('1 to review')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Record correction' }).hasAttribute('disabled')).toBe(true)
  fireEvent.change(screen.getByLabelText('Review note'), { target: { value: 'Point 2 was a volley.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Record correction' }))
  const reopen = await screen.findByRole('button', { name: 'Reopen point' })
  expect(screen.getByText('Correction recorded')).toBeTruthy()
  expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({
    digest: 'digest',
    point: 2,
    tag: 'empty',
    note: 'Point 2 was a volley.',
    action: 'correct',
  })
  fireEvent.click(reopen)
  await screen.findByRole('button', { name: 'Accept frozen call' })
  expect(JSON.parse(String(fetch.mock.calls[1][1].body)).tag).toBe('next')
  expect(data.points[1].hits[0].shot).toBe('smash')
})
it('shows flags without operator controls to viewers', () => {
  render(createElement(ResearchReport, { data: { ...data, operator: false, clips: {} } }))
  expect(screen.getByText('Provisional')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Accept frozen call' })).toBeNull()
  expect(screen.queryByLabelText('Review note')).toBeNull()
})
