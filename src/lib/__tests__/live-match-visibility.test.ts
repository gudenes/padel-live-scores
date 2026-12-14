import { createClient } from '@supabase/supabase-js'
import { afterEach, expect, it, vi } from 'vitest'
import { fetchCurrentLiveCount } from '../current-live-matches'
import { fetchMatchesCalendar } from '../fetch-matches-calendar'
import { fetchMatchesDay } from '../fetch-matches-day'
import { __resetTierVisibilityCache } from '../tier-visibility'

afterEach(() => {
  vi.useRealTimers()
  __resetTierVisibilityCache()
})

it.each([
  { name: 'delayed start', scheduled_at: '2026-12-10T16:00:00Z', started_at: '2026-12-11T17:00:00Z', expected: 1 },
  { name: 'expired start without a schedule', scheduled_at: null, started_at: '2026-12-10T16:00:00Z', expected: 0 },
])('keeps the badge, calendar and day list aligned for a $name', async ({ scheduled_at, started_at, expected }) => {
  vi.setSystemTime(new Date('2026-12-11T18:00:00Z'))
  const client = createClient('https://test.invalid', 'test-key', {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input))
        if (url.pathname.endsWith('/tier_visibility')) return Response.json([])
        // A fixture that always includes started_at would mask a missing SELECT column.
        const fields = url.searchParams.get('select')?.split(',')
        return Response.json([{
          id: 'm1', status: 'live', scheduled_at,
          ...(fields?.includes('started_at') ? { started_at } : {}),
          tournament: { id: 't1', name: 'Test', level: 'p1', ends_at: '2026-12-12' },
        }])
      },
    },
  })

  expect(await fetchCurrentLiveCount(client)).toBe(expected)
  expect((await fetchMatchesCalendar(client, 'en', 'UTC')).hasLiveNow).toBe(expected > 0)
  expect((await fetchMatchesDay(client, '2026-12-11', 'UTC')).totalMatches).toBe(expected)
})
