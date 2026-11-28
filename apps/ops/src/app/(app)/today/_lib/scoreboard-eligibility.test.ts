import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getScoreboardSnapshot, getMatchScoreboard, mapLiveRowToMatch, type LiveOddsRow } from './scoreboard-data'
import { getMatchOddsForDay, getOngoingTournamentOutlooks } from '@/lib/odds-data'
import { PROBABILITY_LEVELS } from '@/lib/probability-eligibility'
import { PROBABILITY_LEVELS as WORKER_LEVELS } from '../../../../../../../padelgod/src/lib/probability-eligibility'

const db = vi.hoisted(() => ({
  data: {} as Record<string, unknown[]>,
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}))
vi.mock('@/lib/supabase', () => ({
  createServiceClient: () => ({ from: (table: string) => {
    const q: Record<string, any> = {}
    const filters: Array<[string, unknown[]]> = []
    for (const method of ['select', 'in', 'gte', 'lte', 'eq', 'neq', 'order', 'limit', 'returns', 'range']) {
      q[method] = (...args: unknown[]) => {
        db.calls.push({ table, method, args })
        if (method === 'in') filters.push([args[0] as string, args[1] as unknown[]])
        return q
      }
    }
    q.maybeSingle = () => Promise.resolve({ data: db.data[table]?.[0] ?? null })
    q.then = (resolve: (value: unknown) => void) => {
      const data = (db.data[table] ?? []).filter(row => filters.every(([field, values]) => {
        if (table !== 'matches' || !['status', 'tournament.level'].includes(field)) return true
        const value = field.split('.').reduce<any>((v, key) => v?.[key], row)
        return values.includes(value)
      }))
      return resolve({ data, error: null })
    }
    return q
  } }),
}))
beforeEach(() => { db.data = {}; db.calls = [] })

describe('probability page eligibility', () => {
  it('keeps worker and admin eligibility aligned across their separate builds', () => {
    expect(PROBABILITY_LEVELS).toEqual(WORKER_LEVELS)
    expect(PROBABILITY_LEVELS).toEqual(['major', 'p1', 'p2', 'finals', 'fip_platinum'])
  })
  it('filters live, finished, and scheduled queries before fetching match histories', async () => {
    const result = await getScoreboardSnapshot('2026-11-28')
    expect(result.matches).toEqual([])
    expect(db.calls).toContainEqual({ table: 'match_live_odds', method: 'in', args: ['matches.tournament.level', PROBABILITY_LEVELS] })
    expect(db.calls).toContainEqual({ table: 'match_live_odds', method: 'eq', args: ['coverage', 'live-pbp'] })
    expect(db.calls.filter(c => c.table === 'matches' && c.method === 'in' && c.args[0] === 'tournament.level')).toHaveLength(2)
    expect(db.calls.some(c => c.table === 'match_live_odds_snapshots')).toBe(false)
  })
  it('does not show an unmodeled scheduled match as 50/50 or count it as modeled', async () => {
    db.data.matches = [{ id: 'm1', status: 'scheduled', tournament: { name: 'P1', level: 'p1' } }]
    const day = await getMatchOddsForDay('2026-11-28')
    expect(day[0]?.prediction).toBeNull()
    const result = await getScoreboardSnapshot('2026-11-28')
    expect(result.matches.filter(m => m.status === 'scheduled')).toEqual([])
    expect(result.kpis.preMatchModeled).toBe(0)
  })
  it('keeps a Premier Finals pre-match prediction without any point data', async () => {
    db.data.matches = [{ id: 'm1', status: 'scheduled', tournament: { name: 'Finals', level: 'finals' } }]
    db.data.model_predictions = [{ match_id: 'm1', pair1_prob: 0.6, pair2_prob: 0.4, pair1_decimal_odds: 1.67, pair2_decimal_odds: 2.5 }]
    const result = await getScoreboardSnapshot('2026-11-28')
    expect(result.matches).toHaveLength(1)
    expect(result.matches[0]).toMatchObject({ status: 'scheduled', tier: 'finals', winProb1: 0.6 })
    expect(result.kpis.preMatchModeled).toBe(1)
    expect(db.calls.some(c => c.table === 'match_points')).toBe(false)
  })
  it('excludes lower-tier scheduled and finished matches before their history queries', async () => {
    db.data.matches = [
      { id: 'silver', status: 'scheduled', tournament: { level: 'fip_silver' } },
      { id: 'gold', status: 'finished', winner_pair: 1, tournament: { level: 'fip_gold' } },
    ]
    const result = await getScoreboardSnapshot('2026-11-28')
    expect(result.matches).toEqual([])
    expect(result.kpis.preMatchModeled).toBe(0)
    expect(db.calls.some(c => ['model_predictions', 'match_points', 'match_live_odds_snapshots'].includes(c.table))).toBe(false)
  })
  it('limits outlooks before requesting per-tournament simulations', async () => {
    await getOngoingTournamentOutlooks()
    expect(db.calls).toContainEqual({ table: 'tournaments', method: 'in', args: ['level', PROBABILITY_LEVELS] })
    expect(db.calls.some(c => c.table === 'model_tournament_predictions')).toBe(false)
  })
  it('applies eligibility to directly opened match drawers', async () => {
    expect(await getMatchScoreboard('excluded')).toBeNull()
    expect(db.calls).toContainEqual({ table: 'matches', method: 'in', args: ['tournament.level', PROBABILITY_LEVELS] })
  })
})

describe('stale point feeds', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  const row: LiveOddsRow = {
    match_id: 'm1', pair1_prob: 0.7, pair2_prob: 0.3,
    pair1_decimal_odds: 1.43, pair2_decimal_odds: 3.33,
    anchor_source: 'model-prediction', coverage: 'live-pbp',
    computed_at: new Date(now - 300_000).toISOString(), matches: null,
  }
  const extras = { sets: [], gameScore: '30-15', servingPlayerId: null, history: [], currentSetStartedAt: null, prematchPair1Prob: 0.6 }
  it('uses the latest point time, so unchanged odds are not mistaken for a stale feed', () => {
    const result = mapLiveRowToMatch(row, { ...extras, lastPointAt: new Date(now - 10_000).toISOString() }, now)
    expect(result.stale).toBe(false)
    expect(result.confidence).toBe('full')
  })
  it.each([null, 'invalid', '2026-11-28T11:57:59Z'])('flags missing/stale point time %s and retains the last estimate', lastPointAt => {
    const result = mapLiveRowToMatch(row, { ...extras, lastPointAt }, now)
    expect(result.stale).toBe(true)
    expect(result.confidence).toBe('low')
    expect(result.winProb1).toBe(0.7)
  })
})
