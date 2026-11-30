import { describe, expect, it } from 'vitest'
import type { Match } from '@/types/match'
import { formatScheduledTime } from '../match-schedule-format'

function match(overrides: Partial<Match> = {}): Match {
  return {
    status: 'scheduled',
    scheduled_at: '2026-12-01T00:00:00+00:00',
    schedule_label: 'Starting at 6:00 PM',
    ...overrides,
  } as Match
}

describe('formatScheduledTime', () => {
  it('shows the Mexico women’s final at its confirmed time in each viewer timezone', () => {
    expect(formatScheduledTime(match(), 'en-GB', 'Europe/Madrid')).toBe('01:00')
    expect(formatScheduledTime(match(), 'en-GB', 'America/Mexico_City')).toBe('18:00')
  })

  it.each(['Not before 6:00 PM', 'Starting at 18:00'])(
    'accepts a confirmed midnight-UTC start with label %s', (schedule_label) => {
      expect(formatScheduledTime(match({ schedule_label }), 'en-GB', 'Europe/Madrid')).toBe('01:00')
    },
  )

  it.each([null, '', 'TBD', 'Followed by', 'Starting at 25:00'])(
    'keeps date-only midnight values hidden without a valid clock: %s', (schedule_label) => {
      expect(formatScheduledTime(match({ schedule_label }), 'en-GB', 'Europe/Madrid')).toBeNull()
    },
  )

  it('preserves the men’s final time', () => {
    expect(formatScheduledTime(match({
      scheduled_at: '2026-12-01T02:00:00+00:00',
      schedule_label: 'Not before 8:00 PM',
    }), 'en-GB', 'Europe/Madrid')).toBe('03:00')
  })

  it.each([null, 'invalid'])('hides missing or invalid timestamps: %s', (scheduled_at) => {
    expect(formatScheduledTime(match({ scheduled_at }), 'en-GB', 'Europe/Madrid')).toBeNull()
  })

  it('does not show a scheduled time for finished matches', () => {
    expect(formatScheduledTime(match({ status: 'finished' }), 'en-GB', 'Europe/Madrid')).toBeNull()
  })
})
