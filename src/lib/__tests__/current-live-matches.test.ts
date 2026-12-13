import { describe, expect, it } from 'vitest'
import { isCurrentLiveMatch } from '../current-live-matches'
import { tournamentDisplayName } from '../tournament-display-name'

describe('current public live matches', () => {
  const now = Date.parse('2026-12-11T18:00:00Z')
  it('ignores a provider live status left on a completed event', () => {
    expect(isCurrentLiveMatch({status:'live', tournament:{ends_at:'2026-10-25'}}, now)).toBe(false)
  })
  it('includes on-court matches and play crossing midnight', () => {
    expect(isCurrentLiveMatch({status:'on_court', started_at:'2026-12-11T17:00:00Z', tournament:{ends_at:'2026-12-12'}}, now)).toBe(true)
    expect(isCurrentLiveMatch({status:'live', started_at:'2026-12-10T23:30:00Z', tournament:{ends_at:'2026-12-10'}}, Date.parse('2026-12-11T01:00:00Z'))).toBe(true)
  })
  it('ignores an expired match in an event that is still running', () => {
    expect(isCurrentLiveMatch({status:'live', started_at:'2026-12-09T17:00:00Z', tournament:{ends_at:'2026-12-12'}}, now)).toBe(false)
  })
  it('requires a live status and an associated event', () => {
    expect(isCurrentLiveMatch({status:'finished', tournament:{ends_at:'2026-12-12'}}, now)).toBe(false)
    expect(isCurrentLiveMatch({status:'live', tournament:null}, now)).toBe(false)
  })
})

describe('league event labels', () => {
  it('identifies PPL events without changing Premier events', () => {
    expect(tournamentDisplayName('Miami', 'ppl')).toBe('PPL Miami')
    expect(tournamentDisplayName('Miami', 'ppl_ii')).toBe('PPL II Miami')
    expect(tournamentDisplayName('Miami P1', 'p1')).toBe('Miami P1')
  })
  it('preserves names that already identify the league', () => {
    expect(tournamentDisplayName('PPL Miami', 'ppl')).toBe('PPL Miami')
    expect(tournamentDisplayName('Pro Padel League Miami', 'ppl')).toBe('Pro Padel League Miami')
  })
})
