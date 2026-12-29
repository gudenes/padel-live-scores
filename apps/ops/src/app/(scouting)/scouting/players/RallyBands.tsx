import { rallyWinColumns } from '@/lib/scouting/intelligence/directory-sort'
import { rallyLength } from '@/lib/scouting/intelligence/rally-length'
import { displayGuide, guideValue } from '@/lib/scouting/intelligence/guide-metrics'
import {
  comparePeerRate,
  peerBandPoints,
  type PlayerSummary,
} from '@/lib/scouting/intelligence/player-metrics'
import type { RateBenchmarks } from '@/lib/scouting/intelligence/rate-benchmarks'
import { MetricTooltip } from './GuideCell'
import tip from './metric-headers.module.css'
import metrics from './player-metrics.module.css'
import css from './rally-bands.module.css'

const n = (value: number) => value.toLocaleString('en')
const winnerBand = 1
const status = { better: 'Above', close: 'Near', worse: 'Below' }
export function RallyLegend() {
  return (
    <span className={css.legend} aria-label="Peer benchmarks">
      {(['better', 'close', 'worse'] as const).map((tone) => (
        <span key={tone} className={metrics.peerTone + ' ' + css.dot} data-tone={tone}>
          {status[tone]}
        </span>
      ))}
      <span>
        peers · Near = ±{peerBandPoints} pp for wins, ±{winnerBand} winner / 100
      </span>
    </span>
  )
}

function compare(value: number | null, peer: RateBenchmarks['M06']) {
  if (value === null || !peer || !peer.denominator) return null
  const reference = peer.numerator / peer.denominator
  const { delta, tone } = comparePeerRate(
    value / 100,
    reference,
    'higher',
    peer.side ? winnerBand : peerBandPoints,
  )
  const unit = peer.side ? ' per 100' : '%'
  const text =
    status[tone] +
    ' peers · ' +
    (reference * 100).toFixed(1) +
    unit +
    ' (' +
    (delta > 0 ? '+' : '') +
    delta.toFixed(1) +
    (peer.side ? ' per 100)' : ' pp)')
  return { tone, reference, text, peer }
}

function Reference({ result, label }: { result: ReturnType<typeof compare>; label: string }) {
  if (!result)
    return (
      <div>
        <span>{label}</span>
        <b>No comparison</b>
      </div>
    )
  const { peer } = result
  return (
    <div className={css.reference}>
      <span>
        {label} · {n(peer.numerator)} / {n(peer.denominator)}
      </span>
      <b className={metrics.peerTone + ' ' + css.dot} data-tone={result.tone}>
        {result.text}
      </b>
    </div>
  )
}

type Band = NonNullable<ReturnType<typeof rallyLength>>[number]
function BandCell({
  sorted,
  band,
  denominator,
  benchmarks,
  index,
  facts,
}: {
  sorted: boolean
  band: Band
  denominator: number
  benchmarks?: RateBenchmarks
  index?: number
  facts?: PlayerSummary['guide']
}) {
  const { label, total, won, winRate, tenths, own, direct, winnersPer100 } = band
  const all = index === undefined
  const pair = compare(winRate, all ? benchmarks?.completeWins : benchmarks?.[`rallyWins-${index}`])
  const winner = compare(winnersPer100, all ? benchmarks?.M06 : benchmarks?.[`rallyWinners-${index}`])
  const counts = n(total) + ' / ' + n(denominator)
  const share = (tenths / 10).toFixed(1) + '%'
  const wins = winRate === null ? '—' : winRate.toFixed(1) + '%'
  const rate =
    winnersPer100 === null ? '—' : all ? displayGuide('M06', winnersPer100, facts) : winnersPer100.toFixed(1)
  const title = all ? label : label + ' shots'
  return (
    <td
      className={css.band}
      data-sorted={sorted || undefined}
      aria-label={[
        title,
        n(total) + ' of ' + n(denominator) + ' rallies',
        all ? '' : share + ' share',
        total ? n(won) + ' won, ' + wins : 'No sample',
        pair?.text,
        own ? n(direct) + ' winners from ' + n(own) + ' own shots · ' + rate + ' per 100' : 'No own shots',
        winner?.text,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      <MetricTooltip
        className={css.target}
        detail={
          <>
            <div className={tip.overline}>
              <strong>{title}</strong>
              <span>Rally length</span>
            </div>
            <div className={tip.lines}>
              <div>
                <span>{all ? 'Complete points' : 'Rally share'}</span>
                <b>
                  {counts}
                  {!all && ' · ' + share}
                </b>
              </div>
              <div>
                <span>Pair wins</span>
                <b>{total ? n(won) + ' / ' + n(total) + ' · ' + wins : '—'}</b>
              </div>
              <Reference result={pair} label="Pair benchmark" />
            </div>
            <div className={tip.lines}>
              <div>
                <span>Winners / own shots</span>
                <b>{own ? n(direct) + ' / ' + n(own) + ' · ' + rate + ' per 100' : '—'}</b>
              </div>
              <Reference
                result={winner}
                label={
                  winner?.peer.side === 'left'
                    ? 'Left-side peers'
                    : winner?.peer.side === 'right'
                      ? 'Right-side peers'
                      : 'Side benchmark'
                }
              />
            </div>
            <p className={tip.scope}>
              Same category and competition filters. Complete official matches only, excluding this player.
              Valid serves count as shots.
            </p>
          </>
        }
      >
        <span className={css.values}>
          <span>{all ? counts : share}</span>
          <b>{wins}</b>
        </span>
        <span
          className={metrics.peerTone + ' ' + css.track}
          data-tone={pair?.tone}
          data-zero={(!!pair && winRate === 0) || undefined}
          aria-hidden
        >
          <i style={{ width: (winRate || 0) + '%' }} />
          {pair && <em style={{ left: pair.reference * 100 + '%' }} />}
        </span>
        <span className={css.winners}>
          <span>{all ? 'Winners / 100' : 'W / 100'}</span>
          <b className={metrics.peerTone + ' ' + css.dot} data-tone={winner?.tone}>
            {rate}
          </b>
        </span>
      </MetricTooltip>
    </td>
  )
}

export function RallyCells({
  summary,
  benchmarks,
  sortKey,
}: {
  summary: PlayerSummary
  benchmarks?: RateBenchmarks
  sortKey?: string
}) {
  const f = summary.guide
  const bands = rallyLength(f)
  if (!bands || !f)
    return (
      <td colSpan={6} className={css.empty}>
        No complete rallies
      </td>
    )
  const overall: Band = {
    label: 'Complete rallies',
    total: f.complete,
    won: f.completeW || 0,
    winRate: (100 * (f.completeW || 0)) / f.complete,
    own: f.own || 0,
    direct: f.direct || 0,
    winnersPer100: guideValue('M06', f),
    tenths: 0,
    remainder: 0,
  }
  return (
    <>
      <BandCell
        sorted={sortKey === rallyWinColumns[0].key}
        band={overall}
        denominator={f.points}
        benchmarks={benchmarks}
        facts={f}
      />
      {bands.map((band, index) => (
        <BandCell
          key={band.label}
          sorted={sortKey === rallyWinColumns[index + 1].key}
          band={band}
          denominator={f.complete}
          benchmarks={benchmarks}
          index={index}
        />
      ))}
    </>
  )
}
