import type { ReportView } from './report-view'
import { shots, type Shot } from './shots'
import { snapshotPairs } from './team-comparison'
import { csvCell } from './csv-cell'

const shotKeys = Object.keys(shots) as Shot[]
const percent = (n: number, total: number) => total ? 100 * n / total : null

export function performanceRows(matchId: string, report: ReportView, scope: string) {
  const d = report.scopes[scope]
  if (!d?.points?.length) return []
  const pairs = snapshotPairs(d)
  const s = d.rallySummary
  return report.players.map((player, index) => {
    const pair = pairs[Math.floor(index / 2)]
    const stat = d.stats[index]
    const score = d.analysis.players[index]
    const own = s?.players[index]
    const mix: Record<string, number | null> = {}
    for (const key of shotKeys) {
      const count = s?.types.find(row => row.key === key)?.counts[index] ?? 0
      mix['shots_' + key] = s ? count : null
      mix['shot_pct_' + key] = own ? percent(count, own.own) : null
    }
    return {
      match_id: matchId, scope, methodology: d.analysis.methodology.id,
      player_id: player.id, player_name: player.name, pair: pair.team,
      player_score: score.score, player_impact: score.impact,
      winners: stat.winners, unforced_errors: stat.unforced,
      forced_errors_created: stat.forcedErrorsCreated, smash_attempts: stat.smashes,
      smash_points_won: stat.smashPointsWon, methodology_assists: stat.assists,
      sequence_assists: s ? s.completePoints.filter(p => p.sequenceAssistBy === index).length : null,
      credited_setup_assists: d.points.filter(p => p.outcome === 'winner' && p.assistBy === index).length,
      pair_points_won: pair.won, pair_service_points_won: pair.serviceWins,
      pair_service_points: pair.served, pair_service_won_pct: percent(pair.serviceWins, pair.served),
      pair_breaks_converted: pair.breaks, pair_break_opportunities: pair.breakPoints,
      pair_clutch_points_won: pair.clutchWon, clutch_points: pair.clutchPoints,
      observed_points: d.points.length, tracked_rallies: s?.complete ?? 0, timed_rallies: s?.timed ?? 0,
      shots_tracked: s?.contacts ?? null, shots_per_rally: s?.length ?? null,
      active_shots_per_min: s?.pace ?? null, mean_seconds_between_shots: s?.gaps.mean ?? null,
      player_shots: own?.own ?? null, player_pct_of_pair_shots: own?.share ?? null,
      player_mean_seconds_between_shots: own?.gaps.mean ?? null, ...mix,
    }
  })
}

export function performanceCsv(matchId: string, report: ReportView, scope: string) {
  const rows = performanceRows(matchId, report, scope)
  if (!rows.length) throw Error('No recorded points for this selection.')
  return [Object.keys(rows[0]), ...rows.map(row => Object.values(row))]
    .map(row => row.map(csvCell).join(',')).join('\r\n')
}
