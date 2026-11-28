import { describe, it, expect, vi } from 'vitest'
import { runLiveOddsUpdater } from '../live-odds-updater.js'
import type { SchedulerDeps } from '../../scheduler.js'

function fixture(level = 'p1') {
  const state: Record<string, unknown[]> = {
    matches: [{ id: 'm1', status: 'live', tournament: { level }, pair1_player1_id: 'a', pair1_player2_id: 'b', pair2_player1_id: 'c', pair2_player2_id: 'd' }],
    match_points: [{ id: 'point1' }],
    sets: [{ pair1_games: 2, pair2_games: 1, is_current: true }],
    games: [{ game_score: '30-15' }],
    model_predictions: [{ id: 'pred1', pair1_prob: 0.6 }],
    players: [],
  }
  const failures: Record<string, unknown> = {}
  const calls: Array<{ table: string; method: string; args: unknown[] }> = []
  const from = vi.fn((table: string) => {
    const query: Record<string, any> = {}
    for (const method of ['select', 'eq', 'neq', 'gte', 'in', 'order', 'limit', 'returns', 'upsert', 'insert']) {
      query[method] = (...args: unknown[]) => { calls.push({ table, method, args }); return query }
    }
    query.then = (resolve: (value: unknown) => void) => resolve({ data: state[table] ?? [], error: failures[table] ?? null })
    return query
  })
  const deps = { supabase: { from }, logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } } as unknown as SchedulerDeps
  return { deps, state, failures, calls, from }
}

describe('live odds eligibility', () => {
  it.each(['fip_gold', 'fip_silver', 'fip_bronze', 'fip_promises', 'ppl', 'unknown'])('skips %s before point/score queries', async level => {
    const f = fixture(level)
    expect((await runLiveOddsUpdater(f.deps)).skippedTier).toBe(1)
    expect(f.from.mock.calls.map(c => c[0])).toEqual(['matches'])
  })
  it.each(['major', 'p1', 'p2', 'finals', 'fip_platinum'])('writes point-based odds for %s', async level => {
    const f = fixture(level)
    expect((await runLiveOddsUpdater(f.deps)).updated).toBe(1)
    expect(f.calls.find(c => c.method === 'upsert')?.args[0]).toMatchObject({ coverage: 'live-pbp', anchor_source: 'model-prediction' })
    expect(f.calls).toContainEqual({ table: 'model_predictions', method: 'eq', args: ['lineup_valid', true] })
  })
  it('requires recent points and pushes the allowlist into the match query', async () => {
    const f = fixture(); f.state.match_points = []
    expect((await runLiveOddsUpdater(f.deps)).skippedNoPbp).toBe(1)
    expect(f.calls).toContainEqual({ table: 'matches', method: 'in', args: ['tournament.level', ['major', 'p1', 'p2', 'finals', 'fip_platinum']] })
    expect(f.calls).toContainEqual({ table: 'match_points', method: 'neq', args: ['source', 'inferred'] })
    expect(f.calls.some(c => c.table === 'match_points' && c.method === 'gte' && c.args[0] === 'created_at')).toBe(true)
    expect(f.from.mock.calls.map(c => c[0])).toEqual(['matches', 'match_points'])
  })
  it.each([null, '', 'junk', '15-', '4-2'])('rejects unusable point score %s without computing an anchor', async score => {
    const f = fixture(); f.state.games = [{ game_score: score }]
    expect((await runLiveOddsUpdater(f.deps)).skippedNoPbp).toBe(1)
    expect(f.from.mock.calls.some(c => c[0] === 'model_predictions')).toBe(false)
  })
  it('does not write or recompute an unchanged score; resumes on a new score', async () => {
    const f = fixture()
    expect((await runLiveOddsUpdater(f.deps)).updated).toBe(1)
    expect((await runLiveOddsUpdater(f.deps)).skippedUnchanged).toBe(1)
    expect(f.from.mock.calls.filter(c => c[0] === 'model_predictions')).toHaveLength(1)
    f.state.games = [{ game_score: '40-15' }]
    expect((await runLiveOddsUpdater(f.deps)).updated).toBe(1)
    expect(f.calls.filter(c => c.method === 'insert')).toHaveLength(2)
  })
  it('fails closed on query errors and retries failed writes', async () => {
    const f = fixture(); f.failures.match_points = { message: 'unavailable' }
    expect((await runLiveOddsUpdater(f.deps)).errors).toBe(1)
    expect(f.calls.some(c => c.method === 'upsert')).toBe(false)
    delete f.failures.match_points
    f.failures.match_live_odds = { message: 'write failed' }
    expect((await runLiveOddsUpdater(f.deps)).errors).toBe(1)
    delete f.failures.match_live_odds
    expect((await runLiveOddsUpdater(f.deps)).updated).toBe(1)
  })
})
