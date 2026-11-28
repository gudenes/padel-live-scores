// live-odds-updater — ~20s worker: for every live match with recent PBP,
// anchors to the latest Elo model_predictions row (or computes a cold-start
// ELo anchor from FIP rankings), reads the live score, runs computeLiveProb,
// and upserts match_live_odds + a snapshot row.

import type { SchedulerDeps } from '../scheduler.js'
import { computeLiveProb } from '../lib/inplay-odds.js'
import { buildScoreState, hasUsablePointScore, type SetRow } from '../lib/live-score-state.js'
import { fipPriorElo, pairWinProbability, toDecimal } from '../lib/elo-model.js'
import { isProbabilityLevel, PROBABILITY_LEVELS, PBP_RECENCY_MS } from '../lib/probability-eligibility.js'

const LIVE = ['live', 'on_court', 'break']
// One cache per DB client; restarts safely recompute once. Prune finished matches.
const lastScores = new WeakMap<object, Map<string, string>>()

interface MatchRow {
  id: string; status: string
  pair1_player1_id: string | null; pair1_player2_id: string | null
  pair2_player1_id: string | null; pair2_player2_id: string | null
  tournament: { level: string | null } | null
}

export async function runLiveOddsUpdater(deps: SchedulerDeps): Promise<{
  updated: number; model: number; coldStart: number; skippedNoPbp: number; skippedTier: number; skippedUnchanged: number; errors: number
}> {
  const { supabase, logger } = deps
  let updated = 0, model = 0, coldStart = 0, skippedNoPbp = 0, skippedTier = 0, skippedUnchanged = 0, errors = 0

  const { data: matches, error } = await supabase
    .from('matches')
    .select('id,status,pair1_player1_id,pair1_player2_id,pair2_player1_id,pair2_player2_id,tournament:tournaments!inner(level)')
    .in('status', LIVE)
    .in('tournament.level', PROBABILITY_LEVELS)
    .returns<MatchRow[]>()
  if (error) { logger.error({ worker: 'live-odds-updater', error: error.message }, 'live match query failed'); return { updated, model, coldStart, skippedNoPbp, skippedTier, skippedUnchanged, errors: 1 } }

  const cache = lastScores.get(supabase) ?? new Map<string, string>()
  lastScores.set(supabase, cache)
  const activeIds = new Set((matches ?? []).map(m => m.id))
  for (const id of cache.keys()) if (!activeIds.has(id)) cache.delete(id)
  const cutoff = new Date(Date.now() - PBP_RECENCY_MS).toISOString()
  for (const m of matches ?? []) {
    try {
      if (!isProbabilityLevel(m.tournament?.level)) { skippedTier++; continue }
      // A score-only feed or a stale point history is not enough for live odds.
      const { data: points, error: pointError } = await supabase.from('match_points')
        .select('id').eq('match_id', m.id).neq('source', 'inferred').gte('created_at', cutoff).limit(1)
      if (pointError) throw pointError
      if (!points?.length) { skippedNoPbp++; continue }

      const { data: sets, error: setsError } = await supabase.from('sets')
        .select('pair1_games,pair2_games,is_current').eq('match_id', m.id).order('set_number', { ascending: true })
      const { data: games, error: gamesError } = await supabase.from('games')
        .select('game_score,is_current').eq('match_id', m.id).eq('is_current', true).limit(1)
      if (setsError || gamesError) throw setsError ?? gamesError
      const setRows = (sets ?? []) as SetRow[]
      const currentGame = games?.[0] ? { game_score: games[0].game_score as string | null } : null
      if (!hasUsablePointScore(setRows, currentGame)) { skippedNoPbp++; continue }
      const score = buildScoreState(setRows, currentGame)
      const signature = JSON.stringify([score, m.pair1_player1_id, m.pair1_player2_id, m.pair2_player1_id, m.pair2_player2_id])
      if (cache.get(m.id) === signature) { skippedUnchanged++; continue }

      const { data: mp, error: predictionError } = await supabase.from('model_predictions')
        .select('id,pair1_prob').eq('match_id', m.id).eq('lineup_valid', true).order('created_at', { ascending: false }).limit(1)
      if (predictionError) throw predictionError
      let anchorPair1: number
      let anchorSource: 'model-prediction' | 'cold-start-elo'
      let anchorId: string | null = null
      if (mp && mp[0]) {
        anchorPair1 = mp[0].pair1_prob as number
        anchorSource = 'model-prediction'
        anchorId = mp[0].id as string
      } else {
        anchorPair1 = await coldStartAnchor(supabase, m)
        anchorSource = 'cold-start-elo'
      }

      const p1 = computeLiveProb(anchorPair1, score)
      const p2 = 1 - p1
      const coverage = 'live-pbp'

      const { error: oddsError } = await supabase.from('match_live_odds').upsert({
        match_id: m.id,
        pair1_prob: p1, pair2_prob: p2,
        pair1_decimal_odds: round3(toDecimal(p1)), pair2_decimal_odds: round3(toDecimal(p2)),
        anchor_source: anchorSource, anchor_prediction_id: anchorId,
        coverage, model_version: 'inplay-v1', computed_at: new Date().toISOString(),
      }, { onConflict: 'match_id' })
      if (oddsError) throw oddsError
      const { error: snapshotError } = await supabase.from('match_live_odds_snapshots').insert({ match_id: m.id, pair1_prob: p1 })
      if (snapshotError) throw snapshotError
      cache.set(m.id, signature)

      updated++
      if (anchorSource === 'model-prediction') model++; else coldStart++
    } catch (e) {
      errors++
      logger.warn({ worker: 'live-odds-updater', matchId: m.id, err: String(e) }, 'live odds update failed')
    }
  }
  logger.info({ worker: 'live-odds-updater', updated, model, coldStart, skippedNoPbp, skippedTier, skippedUnchanged, errors }, 'live-odds-updater done')
  return { updated, model, coldStart, skippedNoPbp, skippedTier, skippedUnchanged, errors }
}

function round3(x: number): number { return Math.round(x * 1000) / 1000 }

async function coldStartAnchor(supabase: SchedulerDeps['supabase'], m: MatchRow): Promise<number> {
  const ids = [m.pair1_player1_id, m.pair1_player2_id, m.pair2_player1_id, m.pair2_player2_id]
  const ranks = new Map<string, number | null>()
  const present = ids.filter((x): x is string => !!x)
  if (present.length) {
    const { data, error } = await supabase.from('players').select('id,ranking').in('id', present)
    if (error) throw error
    for (const p of data ?? []) ranks.set(p.id as string, (p.ranking as number | null) ?? null)
  }
  const elo = (id: string | null) => fipPriorElo(id ? ranks.get(id) ?? null : null)
  const pair1Elo = (elo(m.pair1_player1_id) + elo(m.pair1_player2_id)) / 2
  const pair2Elo = (elo(m.pair2_player1_id) + elo(m.pair2_player2_id)) / 2
  return pairWinProbability(pair1Elo, pair2Elo)
}
