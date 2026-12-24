'use client'
import { useState, type ReactNode } from 'react'
import type { AnalysisResult } from '@/lib/scouting/use-analysis-result'
import { missingLoad, loadPeak, loadDistance, type Load } from '@/lib/scouting/movement-load'
import { usePublishedMovement } from '@/lib/scouting/use-published-movement'
import { useMovementSeries } from '@/lib/scouting/use-movement-series'
import { intensityBins, speedBands, type SpeedSample } from '@/lib/scouting/movement-series'
import './movement-dashboard.css'
import CourtZoneMap from './CourtZoneMap'
import CourtHeatmap from './CourtHeatmap'
import { movementHeat } from '@/lib/scouting/movement-report'
import MovementEfforts from './MovementEfforts'
import type { Metric } from './court-density'
import {
  movementGroups,
  summarizeMovement,
  breakMovement,
  type MovementPoint,
} from '@/lib/scouting/movement-breakdown'
export const clockLabel = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
function MovementPlot({
  samples,
  start,
  end,
  clock,
  onSeek,
}: {
  samples: SpeedSample[]
  start: number
  end: number
  clock?: number
  onSeek?: (t: number) => void
}) {
  const width = 900,
    height = 180,
    pad = 36,
    span = Math.max(1, end - start),
    x = (t: number) => pad + ((t - start) / span) * (width - pad - 12)
  const max = Math.max(20, ...samples.map((s) => s.speed))
  const y = (n: number) => height - 28 - (n / max) * (height - 45)
  return (
    <div className="mv-plot">
      <svg
        onClick={
          onSeek
            ? (e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const t =
                  start + ((((e.clientX - rect.left) / rect.width) * width - pad) / (width - pad - 12)) * span
                onSeek(Math.max(start, Math.min(end, t)))
              }
            : undefined
        }
        style={{ cursor: onSeek ? 'pointer' : undefined }}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Observed one-second speed over video time"
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad} x2={width - 12} y1={y(max * f)} y2={y(max * f)} stroke="#e2e6dc" />
            <text x="2" y={y(max * f) + 4}>
              {Math.round(max * f)}
            </text>
          </g>
        ))}
        {samples.map((s, i) => {
          const prev = samples[i - 1]
          return prev && prev.segment === s.segment && s.time - prev.time < 1.3 ? (
            <line
              key={i}
              x1={x(prev.time)}
              y1={y(prev.speed)}
              x2={x(s.time)}
              y2={y(s.speed)}
              stroke="#70972e"
              strokeWidth="2"
            />
          ) : (
            <circle key={i} cx={x(s.time)} cy={y(s.speed)} r="2" fill="#70972e" />
          )
        })}
        {Array.from({ length: 5 }, (_, i) => start + (span * i) / 4).map((t) => (
          <text
            key={t}
            x={x(t)}
            y={height - 5}
            textAnchor={t === start ? 'start' : t === end ? 'end' : 'middle'}
          >
            {clockLabel(t)}
          </text>
        ))}
        {clock !== undefined && clock >= start && clock <= end && (
          <line x1={x(clock)} x2={x(clock)} y1="8" y2={height - 25} stroke="#ef8270" strokeWidth="2" />
        )}
      </svg>
      {onSeek && (
        <input
          aria-label="Seek video from movement graph"
          type="range"
          min={start}
          max={end}
          step="0.1"
          value={Math.max(start, Math.min(end, clock ?? start))}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
      )}
    </div>
  )
}
export function MovementDetails({
  result,
  playerKey,
  playerTeam,
  playerPicker,
  points = [],
  scope = 'all',
  density,
  onPaths,
  load,
}: {
  density: boolean
  onPaths: () => void
  load: Load
  scope?: string
  result: AnalysisResult
  playerKey: string
  playerTeam: 'a' | 'b'
  playerPicker?: ReactNode
  points?: MovementPoint[]
}) {
  const [metric, setMetric] = useState<Metric>()
  const { detail, data, motion, progress, error, ready } = usePublishedMovement(result, playerKey)
  const [level, setLevel] = useState<'all' | 'set' | 'game' | 'point'>(scope === 'all' ? 'all' : 'set'),
    [groupId, setGroupId] = useState('s' + scope)
  const manifest = result.manifest,
    m = manifest.performance[playerKey]
  const grouped = movementGroups(
    points,
    level === 'all' ? 'set' : level,
    manifest.start,
    manifest.end,
    manifest.broadcastOffset,
    manifest.scoutingAlignment,
  )
  const group =
    level === 'all' ? undefined : (grouped.groups.find((g) => g.id === groupId) ?? grouped.groups[0])
  const intervals = new Map(
    detail?.intervals.filter((item) => item.level === level).map((item) => [item.id, item]),
  )
  const saved = level === 'all' ? detail?.all : intervals.get(group?.id ?? '')
  const fallback = saved
    ? undefined
    : summarizeMovement(data?.[playerKey] ?? [], level === 'all' ? undefined : (group?.windows ?? []))
  const sampleSeconds = saved?.summary.sampleSeconds ?? fallback?.seconds ?? 0
  const samples = fallback?.samples ?? [],
    bands = saved?.bands ?? speedBands(samples)
  const start = group?.windows[0]?.start ?? manifest.start,
    end = group?.windows.at(-1)?.end ?? manifest.end
  const breaks =
    saved?.breaks ??
    breakMovement(
      points,
      data?.[playerKey] ?? [],
      start,
      end,
      manifest.broadcastOffset,
      manifest.scoutingAlignment,
      playerTeam,
    )
  const selectedLoad = saved?.summary ?? (level === 'all' || group?.id === 's' + scope ? load : missingLoad)
  return (
    <>
      <div className="ml-filters">
        {playerPicker}
        <div className="ml-interval">
          <div className="mc-switch" role="group" aria-label="Movement interval type">
            {(['all', 'set', 'game', 'point'] as const).map((v) => (
              <button
                className="ui-btn"
                key={v}
                type="button"
                aria-pressed={level === v}
                data-size="sm"
                data-variant={level === v ? 'primary' : 'ghost'}
                onClick={() => {
                  if (v !== level) {
                    setLevel(v)
                    setGroupId(v === 'set' ? 's' + scope : '')
                  }
                }}
              >
                {{ all: 'Full analysis', set: 'By set', game: 'By game', point: 'By point' }[v]}
              </button>
            ))}
          </div>
          {level !== 'all' && (
            <select
              aria-label="Movement interval"
              value={group?.id ?? ''}
              onChange={(e) => setGroupId(e.target.value)}
            >
              {grouped.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      {level !== 'all' && !group ? (
        <p role="status">No aligned points available.</p>
      ) : (
        <>
          {error ? (
            <p role="alert">{error}</p>
          ) : !ready ? (
            <div className="ml-loading" role="status">
              Loading tracking…{progress > 0 ? ' ' + progress + '%' : ''}
            </div>
          ) : (
            <MovementEfforts
              key={JSON.stringify([playerKey, level, group?.id])}
              heat={saved?.heat ?? movementHeat(samples)}
              saved={saved?.efforts}
              load={selectedLoad}
              density={density}
              surface={{ metric, onMetric: setMetric }}
              onPaths={onPaths}
              interval={group?.label ?? 'Full analysis'}
              motion={motion?.[playerKey] ?? []}
              windows={level === 'all' ? undefined : (group?.windows ?? [])}
              start={start}
              end={end}
              intensity={saved?.bins ?? intensityBins(samples, start, end)}
              events={breaks.events.map((e) => ({
                ...e,
                role: e.team === playerTeam ? 'winning' : 'saving',
              }))}
            />
          )}
          {level !== 'all' && (
            <details className="ml-info">
              <summary>Interval breakdown</summary>
              {grouped.excluded > 0 && <p>{grouped.excluded} points missing timing</p>}{' '}
              <div className="mv-breakdown-table">
                <table>
                  <thead>
                    <tr>
                      <th>Interval</th>
                      <th>Tracked time</th>
                      <th>Observed distance</th>
                      <th>Avg speed</th>
                      <th>Peak speed (1 s)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grouped.groups.map((g) => {
                      const v = intervals.get(g.id)?.summary ?? missingLoad
                      return (
                        <tr key={g.id} aria-selected={group?.id === g.id}>
                          <th>
                            <button
                              className="ui-btn"
                              data-size="sm"
                              data-variant="ghost"
                              type="button"
                              onClick={() => setGroupId(g.id)}
                            >
                              {g.label}
                            </button>
                          </th>
                          <td>{ready ? clockLabel(v.seconds) : '—'}</td>
                          <td>
                            {v.distance == null
                              ? '—'
                              : level === 'set'
                                ? loadDistance(v.distance) + ' km'
                                : v.distance.toFixed(1) + ' m'}
                          </td>
                          <td>{v.average?.toFixed(1) ?? '—'} km/h</td>
                          <td>{loadPeak(v.peak)} km/h</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          {(level === 'game' || level === 'point') && group && (
            <details className="ml-info">
              <summary>Courts for {group.label}</summary>
              <div className="mv-chart-grid">
                <article>
                  <h4>Court distribution</h4>
                  <CourtZoneMap seconds={saved?.summary.zones ?? fallback?.zones ?? [0, 0, 0]} />
                </article>
                <article>
                  <CourtHeatmap samples={samples} heat={saved?.heat} loading={!ready} />
                </article>
              </div>
            </details>
          )}
          <details className="ml-info">
            <summary>Speed & coverage</summary>{' '}
            <div className="mv-chart-grid">
              <article style={{ gridColumn: '1 / -1' }}>
                <p>{clockLabel(sampleSeconds)} covered</p>
                {['0–3', '3–6', '6–12', '12+'].map((label, i) => (
                  <div className="mv-band" key={label}>
                    <span>{label} km/h</span>
                    <div>
                      <i
                        style={{
                          width: `${bands[i].percent}%`,
                          background: ['#b7d87b', '#99bd59', '#739b36', '#416426'][i],
                        }}
                      />
                    </div>
                    <b>{ready && sampleSeconds ? bands[i].percent.toFixed(1) + '%' : '—'}</b>
                  </div>
                ))}
                <h4>Tracking coverage</h4>
                <p>
                  {level === 'all'
                    ? 'Valid average-speed time'
                    : 'Complete observed windows within this selection'}
                </p>
                <strong className="mv-coverage">
                  {clockLabel(level === 'all' ? (m?.average_coverage_s ?? 0) : sampleSeconds)}
                </strong>
                <p>
                  {level === 'all'
                    ? 'Estimated distance during gaps · ' + Math.round(m?.inferred_distance_m ?? 0) + ' m'
                    : 'Observed time only'}
                </p>
              </article>
            </div>
          </details>
          <details className="ml-info">
            <summary>Break points</summary>
            <div className="mv-break-comparison">
              {breaks.comparisons.map((v) => (
                <div key={v.label}>
                  <h4>{v.label}</h4>
                  <p>
                    {v.role === 'saving'
                      ? 'Own team serving'
                      : v.role === 'winning'
                        ? 'Own team returning'
                        : 'No break point'}
                  </p>
                  <strong>
                    {ready && v.intensity !== null ? v.intensity.toFixed(1) : '—'}{' '}
                    <small>m/min tracked</small>
                  </strong>
                  <p>
                    {v.trackedPoints} / {v.points} rallies tracked · {clockLabel(v.seconds)} observed
                  </p>
                  <p>Average speed: {v.average?.toFixed(1) ?? '—'} km/h</p>
                  {v.role !== 'other' && (
                    <p>
                      {v.successes} / {v.points}{' '}
                      {v.role === 'saving' ? 'break points saved' : 'break points converted'}
                    </p>
                  )}
                </div>
              ))}
            </div>
            {!breaks.events.length && <p>No aligned break-point rallies in this interval.</p>}
          </details>{' '}
        </>
      )}
    </>
  )
}
export function VideoMovement({
  result,
  clock,
  onSeek,
  initialKey,
}: {
  result: AnalysisResult
  clock: number
  onSeek: (t: number) => void
  initialKey?: string | null
}) {
  const [open, setOpen] = useState(!!initialKey),
    [key, setKey] = useState(
      result.manifest.players.some((p) => p.key === initialKey)
        ? initialKey!
        : result.manifest.players[0].key,
    )
  const { data, progress, error } = useMovementSeries(result, open)
  const start = Math.max(result.manifest.start, clock - 30),
    end = Math.min(result.manifest.end, Math.max(start + 1, clock + 30))
  const samples = (data?.[key] ?? []).filter((s) => s.time >= start && s.time <= end)
  return (
    <section className="mv-dashboard mv-video">
      <div className="mv-top">
        <button className="ui-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          Movement {open ? '−' : '+'}
        </button>
        <span>Speed and footage, on the same clock</span>
      </div>
      {open && (
        <>
          <div className="mv-selectors">
            {result.manifest.players.map((p) => (
              <button
                key={p.key}
                className="ui-btn"
                data-variant={key === p.key ? 'primary' : 'default'}
                onClick={() => setKey(p.key)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <p>Observed speed · km/h · 1-second displacement · scrub below to review</p>
          {error ? (
            <p role="alert">{error}</p>
          ) : !data ? (
            <p role="status">Loading saved tracking… {progress}%</p>
          ) : clock > result.manifest.end || clock < result.manifest.start ? (
            <p>No analysis at this video time.</p>
          ) : (
            <MovementPlot samples={samples} start={start} end={end} clock={clock} onSeek={onSeek} />
          )}
          <p>Blank intervals mean unavailable tracking. They do not mean zero speed.</p>
        </>
      )}
    </section>
  )
}
