import { useMemo } from 'react'
import { formatImpact, methodologyAnalysis, scoringAssist } from '@/lib/scouting/methodology'
import type { ReportView } from '@/lib/scouting/report-view'
import css from './sequence-comparison.module.css'

export default function SequenceComparison({ data, scope }: { data: ReportView; scope: string }) {
  const view = data.scopes[scope] ?? data.scopes.all
  const baseline = useMemo(() => methodologyAnalysis(view.points, 'v1.5'), [view.points])
  if (!view.assistCoverage) return null
  const { verified, finishes } = view.assistCoverage
  const fallback = finishes - verified
  return (
    <details className={css.comparison}>
      <summary>
        <b>v2.0 · Extended assist simulation</b>
        <span>
          {scope === 'all' ? 'Full match' : 'Set ' + scope} ·{' '}
          {finishes ? verified + '/' + finishes + ' finishes verified' : 'No recorded finishes'}
          {fallback > 0 && ' · ' + fallback + ' scored with v1.5'}
        </span>
        <strong>Compare with v1.5</strong>
      </summary>
      <div className={css.body}>
        <p>
          Each partner gets half the credit when the partner played the previous team shot. That gives each
          player +0.50 on a winner or +0.25 on a forcing shot before pressure weighting. Production and error
          penalties stay the same.
        </p>
        {fallback > 0 && (
          <p>
            Incomplete sequences retain saved winner assists and the original forcing credit. Only verified
            finishes use the sequence rule.
          </p>
        )}
        <div className={css.scroll}>
          <table aria-label="Player results from v1.5 to v2.0">
            <thead>
              <tr>
                <th>Player</th>
                <th>Assists</th>
                <th>Impact</th>
                <th>Score / 10</th>
              </tr>
            </thead>
            <tbody>
              {data.players.map((player, index) => {
                const before = baseline.players[index]
                const after = view.analysis.players[index]
                const saved = view.points.filter((p) => scoringAssist(p, 'v1.5') === index).length
                return (
                  <tr key={player.id}>
                    <th scope="row">{player.name}</th>
                    <td>
                      {saved} → <b>{view.stats[index].assists}</b>
                    </td>
                    <td>
                      {formatImpact(before.impact)} → <b>{formatImpact(after.impact)}</b>
                    </td>
                    <td>
                      {before.score?.toFixed(1) ?? '—'} → <b>{after.score?.toFixed(1) ?? '—'}</b>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  )
}
