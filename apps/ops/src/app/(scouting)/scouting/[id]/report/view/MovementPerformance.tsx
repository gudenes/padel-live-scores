'use client'
import Image from 'next/image'
import { linkedTrack } from '@/lib/scouting/tracking-roster'
import type { MatchReviewContext } from '@/lib/scouting/review-context'
import { useEffect, useState } from 'react'
import type { MovementPoint } from '@/lib/scouting/movement-breakdown'
import OverviewMovement from './OverviewMovement'
import { MovementDetails } from './MovementCharts'
import './movement-dashboard.css'
import MovementComparison, { courtModes, type CourtMode } from './MovementComparison'
import { loadDistance, matchLoad, missingLoad } from '@/lib/scouting/movement-load'
import { useMovementOverview } from '@/lib/scouting/use-published-movement'
import { useAnalysisResult, type AnalysisResult } from '@/lib/scouting/use-analysis-result'
type Movement = {
  distance_m: number
  inferred_distance_m: number
  max_speed_kmh: number | null
  average_speed_kmh: number | null
  average_coverage_s: number
}
type Result = { matchId: string; duration_s: number; players: Record<string, Movement> }
function LegacyMovementPerformance({
  players,
  scope,
  focusedPlayer,
  context,
  state,
}: {
  state: ReturnType<typeof useAnalysisResult>
  players: { id: string; name: string; avatar: string }[]
  scope: string
  points?: MovementPoint[]
  focusedPlayer: number | null
  onReviewMovement?: (t: number, playerKey: string) => void
  context?: MatchReviewContext
}) {
  const legacyMatchId = context?.matchId
  const [legacy, setLegacy] = useState<Result | null>(null),
    result = state.result
  useEffect(() => {
    if (
      context?.shareToken ||
      legacyMatchId !== '53969a2c-431f-4ccc-a0e0-fc4cc84bcdfa' ||
      !state.loaded ||
      state.videoId
    )
      return
    let active = true
    fetch('/lab-vision/match1/performance.json')
      .then((r) => r.json())
      .then((d) => {
        if (active) setLegacy(d)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [legacyMatchId, context?.shareToken, state.loaded, state.videoId])
  if (!context) return null
  if (!result && (!legacy || state.videoId)) {
    return (
      <p className="muted" role="status">
        {state.loaded ? 'Movement tracking is unavailable for this report.' : 'Checking movement tracking…'}
      </p>
    )
  }
  const manifest = result?.manifest,
    summary = manifest
      ? `${manifest.partial ? 'Sample' : 'Match analysis'} · ${Math.round(manifest.end - manifest.start)} seconds processed · ${Math.floor(manifest.start / 60)}:${String(Math.floor(manifest.start % 60)).padStart(2, '0')}–${Math.floor(manifest.end / 60)}:${String(Math.floor(manifest.end % 60)).padStart(2, '0')}`
      : 'Full match'
  const metric = (p: { id: string; name: string }, i: number) => {
    if (!manifest) return legacy?.players[p.id]
    const identity = linkedTrack(p, i, manifest.players)
    return identity ? (manifest.performance[identity.key] as Movement) : undefined
  }
  return (
    <section className="movement-performance" aria-label="Player movement metrics">
      <header>
        <div>
          <h3>Movement performance</h3>
          <p>
            {summary} · Lab Vision estimates
            {scope !== 'all' ? ' · set filtering does not apply to these totals' : ''}
          </p>
        </div>
        <span>Beta</span>
      </header>
      <div className="movement-player-grid">
        {players.map((p, i) => {
          const m = metric(p, i)
          if (!m || (focusedPlayer != null && focusedPlayer !== i)) return null
          return (
            <article key={p.id}>
              <div className="movement-player-name">
                <Image unoptimized width={40} height={40} src={p.avatar} alt="" />
                <strong>{p.name}</strong>
              </div>
              <dl>
                <div>
                  <dt>{manifest?.partial ? 'Sample distance' : 'Observed distance'}</dt>
                  <dd>
                    {loadDistance(matchLoad(m).distance)} <small>km</small>
                  </dd>
                </div>
                <div>
                  <dt>Peak speed</dt>
                  <dd>
                    {m.max_speed_kmh == null ? '—' : m.max_speed_kmh.toFixed(1)} <small>km/h</small>
                  </dd>
                </div>
                <div>
                  <dt>Average speed</dt>
                  <dd>
                    {m.average_speed_kmh == null ? '—' : m.average_speed_kmh.toFixed(1)} <small>km/h</small>
                  </dd>
                </div>
              </dl>
              <p>
                {Math.floor(m.average_coverage_s / 60)}m {Math.floor(m.average_coverage_s % 60)}s valid speed
                coverage · {Math.round(m.inferred_distance_m)} m inferred distance
              </p>
            </article>
          )
        })}
      </div>
      {manifest && players.some((p, i) => !metric(p, i)) && (
        <p role="status">
          Some player identities could not be linked. Review the player assignments in Video review.
        </p>
      )}
      <details>
        <summary>How these measurements work</summary>
        <p>
          Observed distance excludes gap estimates. Peak speed is the highest one-second observed speed.
          Average speed is observed distance divided by valid observed time, including stationary intervals;
          gaps and camera cuts are excluded. Tracking identities after cuts remain provisional, and some
          replay footage may remain.
        </p>
      </details>
    </section>
  )
}

type Props = Omit<Parameters<typeof LegacyMovementPerformance>[0], 'state'> & {
  onSelectPlayer?: (index: number) => void
}
export default function MovementPerformance(props: Props) {
  const state = useAnalysisResult(props.context),
    { result } = state
  const [selected, setSelected] = useState(props.focusedPlayer ?? 0)
  if (!result) return <LegacyMovementPerformance state={state} {...props} />
  const available = props.players
    .map((p, i) => ({ p, i, identity: linkedTrack(p, i, result.manifest.players) }))
    .filter((v) => v.identity)
  if (props.focusedPlayer != null && !available.some((v) => v.i === props.focusedPlayer))
    return (
      <p role="status">No movement track is linked to this player. Check the assignments in Video review.</p>
    )
  const current = available.find((v) => v.i === (props.focusedPlayer ?? selected)) ?? available[0]
  if (!current) return <LegacyMovementPerformance state={state} {...props} />
  return (
    <LoadDashboard
      {...props}
      result={result}
      current={current.i}
      playerKey={current.identity!.key}
      onPlayer={(index) => {
        setSelected(index)
        props.onSelectPlayer?.(index)
      }}
    />
  )
}
function LoadDashboard({
  result,
  players,
  scope,
  current,
  points = [],
  playerKey,
  onPlayer,
}: Props & { result: AnalysisResult; current: number; playerKey: string; onPlayer: (i: number) => void }) {
  const { view, groups, ready, error } = useMovementOverview(result, players, points, scope)
  const available = view.rows.map((row) => ({ p: players[row.i], i: row.i }))
  const m = result.manifest.performance[playerKey]
  const load = view.rows.find((row) => row.i === current) ?? (scope === 'all' ? matchLoad(m) : missingLoad)
  const [mode, setMode] = useState<'3D density' | 'Sprint paths' | CourtMode>('3D density')
  const measured = view.rows.filter((row) => row.distance != null).length
  const single = mode === '3D density' || mode === 'Sprint paths'
  const playerPicker = (
    <div role="group" aria-label="Movement player" className="mc-switch ml-picker">
      {available.map(({ p, i }) => {
        const surname = p.name.trim().split(/\s+/).at(-1)
        const unique = available.every(
          ({ p: other, i: index }) => index === i || other.name.trim().split(/\s+/).at(-1) !== surname,
        )
        return (
          <button
            type="button"
            className="ui-btn"
            data-size="sm"
            key={p.id}
            aria-label={p.name}
            title={p.name}
            aria-pressed={i === current}
            data-variant={i === current ? 'primary' : 'ghost'}
            onClick={() => onPlayer(i)}
          >
            <Image unoptimized width={30} height={30} src={p.avatar} alt="" />
            <span>{unique ? surname : p.name}</span>
          </button>
        )
      })}
    </div>
  )
  return (
    <section className="mv-dashboard ml-dashboard" aria-label="Movement load">
      <div className="mv-top ml-top">
        <div>
          <h3>Movement load</h3>
          <span>
            {scope === 'all' ? (result.manifest.partial ? 'Sample' : 'Full match') : 'Set ' + scope} ·{' '}
            {view.distance != null
              ? loadDistance(view.distance) +
                ' km across ' +
                measured +
                (measured === 1 ? ' player' : ' players')
              : ready || error
                ? 'Distance unavailable for this selection'
                : 'Loading distance…'}
          </span>
        </div>
        <div className="mc-switch ml-modes" role="group" aria-label="Court view">
          {(['3D density', 'Sprint paths', ...courtModes] as const).map((label) => (
            <button
              type="button"
              className="ui-btn"
              data-size="sm"
              key={label}
              aria-pressed={mode === label}
              data-variant={mode === label ? 'primary' : 'ghost'}
              onClick={() => setMode(label)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {ready && available.length < 4 && <p role="status">Check unlinked players in Video review.</p>}
      {error ? (
        <p role="alert">{error}</p>
      ) : !ready ? (
        <p role="status">Loading movement…</p>
      ) : single ? (
        <MovementDetails
          key={scope}
          scope={scope}
          result={result}
          playerKey={playerKey}
          points={points}
          playerTeam={current < 2 ? 'a' : 'b'}
          playerPicker={playerPicker}
          load={load}
          density={mode === '3D density'}
          onPaths={() => setMode('Sprint paths')}
        />
      ) : (
        <MovementComparison
          mode={mode}
          players={players}
          view={view}
          scope={scope}
          selected={current}
          onPlayer={(i) => {
            onPlayer(i)
            setMode('3D density')
          }}
        />
      )}
      {ready && !error && (
        <OverviewMovement
          view={view}
          scope={scope}
          players={players}
          excluded={groups.excluded}
          partial={result.manifest.partial}
        />
      )}
      <details className="ml-info">
        <summary>Measurement notes</summary>
        <p>
          Distance excludes gaps. Match peak speed uses a rolling second. Sprint speed is estimated over
          roughly half a second. A sprint lasts at least 0.5 s at 12 km/h or more.
        </p>
        <p>
          Both ends are combined. Court surfaces are smoothed. Labels show the measured values per area. Time
          on court, speed bands and intensity use complete one-second observations. Gaps and camera cuts may
          split efforts or affect player identity.
        </p>
        <p>
          Full analysis includes time between points. Set and game views use aligned points. Break-point
          comparisons include the selected player’s partner and depend on rally length and tracking coverage.
        </p>
      </details>
    </section>
  )
}
