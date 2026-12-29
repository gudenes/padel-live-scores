import { expect, it } from 'vitest'
import { completeMatchCsvParts } from '../full-match-data'
import { completeMatchExport } from '../complete-match-export'
import { pointsCsv } from '../export'
import { freshDoc, type Event } from '../model'
import { performanceCsv, performanceRows } from '../performance-export'
import { reportView, type ReportContext } from '../report-view'
import { savedReport } from '../saved-report'

const players = ['=One', 'Two', 'Three', 'Four'].map((name, i) => ({ name, id: 'p' + i }))
const events: Event[] = [
  { id: 'r', at: '2026-10-04T12:00:00Z', kind: 'point', player: 1, outcome: 'winner', shot: 'volley', assistBy: 0, smash: false },
]
const doc = { ...freshDoc(), events }
const saved = savedReport({ players, revision: 1, updated_at: events[0].at, document: doc }, 'admin')
const context = {meta: {}, avatars: {}, pbp: []} as unknown as ReportContext

function trackedReport() {
  const rallies = [{
    id: 'r', point: {}, end: {time: 5},
    touches: [2, 1].map((player, index) => ({player, snapshot: {time: index + 2}, order: [0, 1, 2, 3]})),
    observations: {version: 1, serve: {player: 0, shot: 'serve', t: 1}, taps: [{index: 0, shot: 'return'}]},
  }]
  return reportView({...saved, source: 'video', original: { rallies }}, context)
}

it('exports the same valid serve, shot mix, pace and direct-winner assist for the match and set', () => {
  const report = trackedReport()
  const full = completeMatchExport({matchId: 'm'}, report, {videoId: null, result: null})
  for (const scope of ['all','1']) {
    const rows = performanceRows('m', report, scope)
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({
      scope, player_id: 'p0', player_shots: 1, shots_serve: 1, shot_pct_serve: 100,
      sequence_assists: 1, credited_setup_assists: 1, shots_tracked: 3, shots_per_rally: 3,
      mean_seconds_between_shots: 1, active_shots_per_min: 45, pair_points_won: 1,
    })
    expect(rows[1]).toMatchObject({shots_volley: 1, winners: 1, sequence_assists: 0})
    expect(full.playerPerformance?.metricsByScope[scope]).toEqual(rows)
    const csv = performanceCsv('m', report, scope)
    expect(csv).toContain("'=One")
    expect(csv.split('\r\n')).toHaveLength(5)
    const d = report.scopes[scope]
    const points = pointsCsv(players, doc, d.points, d)
    expect(points).toContain('sequence_assist_player_id')
    expect(points).toContain('""shot"":""serve""')
    expect(points).toContain('""shot"":""volley""')
    expect(points.split('\r\n')).toHaveLength(2)
  }
  expect(completeMatchCsvParts(full).join('')).toContain('/playerPerformance/metricsByScope/all/0')
})

it('preserves point data without fabricating shot mix from a finishing shot', () => {
  const report = reportView(saved, context)
  expect(performanceRows('m', report, 'all')[1]).toMatchObject({
    winners: 1, shots_tracked: null, player_shots: null, shots_volley: null, sequence_assists: null,
  })
  expect(performanceRows('m', report, '2')).toEqual([])
  expect(pointsCsv(players, doc)).not.toContain('shot_sequence_json')
})
