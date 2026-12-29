import type { WinnerAssists } from '@/lib/scouting/intelligence/winner-assists'
import css from './winner-assists.module.css'

type Props = { stats: WinnerAssists; matches: number; points: number }
const num = (x: number) => x.toLocaleString('en')
const rate = (x: number | null) => (x === null ? '—' : (100 * x).toFixed(2) + ' per 100 own shots')

export default function WinnerAssistCard({ stats: s, matches, points }: Props) {
  const percent = s.share === null ? null : (s.share * 100).toFixed(1) + '%'
  return (
    <section className={css.card} aria-label="Assists on direct winners" id="winner-assists">
      <header>
        <h2>Assists on direct winners</h2>
        <span>
          {s.matches} of {matches} scouted matches
        </span>
      </header>
      {s.sequence === null ? (
        <p>Complete shot sequences are unavailable for this selection.</p>
      ) : (
        <div className={css.figures}>
          <div>
            <span>Sequence assists</span>
            <strong>{num(s.sequence)}</strong>
            <small>{rate(s.sequenceRate)}</small>
          </div>
          <div>
            <span>Setup assists</span>
            <strong>{s.setup ?? '—'}</strong>
            <small>
              {s.setup === null ? s.reviewed + ' of ' + s.sequence + ' reviewed' : rate(s.setupRate)}
            </small>
          </div>
          <div className={css.share}>
            <span>Setup share</span>
            <strong>{percent ?? '—'}</strong>
            {percent ? (
              <>
                <div className={css.meter} aria-hidden="true">
                  <div style={{ width: percent }} />
                </div>
                <small>
                  {s.setup} of {s.sequence} created the opening
                </small>
              </>
            ) : (
              <small>{s.sequence ? 'Review incomplete' : 'No qualifying sequences'}</small>
            )}
          </div>
        </div>
      )}
      <details>
        <summary>How assists affect Player Impact</summary>
        <p>
          <b>Sequence assists</b> count the last team shot before a partner’s direct winner. A serve can
          qualify. Forced errors are excluded.
        </p>
        <p>
          <b>Setup assists</b> are the reviewed subset where that shot created the opening. Only a saved setup
          splits winner credit in Player Impact v1.5. Each partner receives half the weighted credit. Sequence
          assists add no extra credit.
        </p>
        <p>
          This comparison covers {num(s.rallies)} of {num(points)} points with complete shot sequences and{' '}
          {num(s.shots)} shots by this player. Player Impact uses saved credits across all {matches} scouted
          matches.
        </p>
        {s.sequence !== null && (
          <p>
            {s.reviewed} of {s.sequence} sequences reviewed · {s.credited} credited
            {s.setup === null ? ' so far. The setup total is withheld until review is complete.' : '.'}
          </p>
        )}
      </details>
    </section>
  )
}
