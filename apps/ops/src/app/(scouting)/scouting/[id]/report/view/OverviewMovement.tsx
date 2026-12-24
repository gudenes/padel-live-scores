'use client'
import Image from 'next/image'
import { useState } from 'react'
import type { MovementScope } from '@/lib/scouting/movement-report'
import { loadPeak, loadDistance } from '@/lib/scouting/movement-load'
import MovementWave from './MovementWave'

type Props = {
  players: { id: string; name: string; avatar: string }[]
  view: MovementScope
  scope: string
  excluded: number
  partial?: boolean
}
export default function OverviewMovement(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <details className="ml-info" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Match movement · {props.scope === 'all' ? 'Full match' : 'Set ' + props.scope}</summary>
      {open && <MatchSummary {...props} />}
    </details>
  )
}
function MatchSummary({ players, view, scope, excluded, partial }: Props) {
  const [sort, setSort] = useState<'peak' | 'sprints' | 'distance'>('peak')
  const { start, end, series } = view
  const ranked = view.rows
    .map((row) => ({ ...players[row.i], ...row }))
    .sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1))
  const { distance, intensity, sprints } = view
  const fastest = ranked.find((row) => row.i === view.fastest)
  const linked = ranked.length
  const available = intensity != null,
    fmt = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`
  return (
    <section className="ov-movement" aria-label="Match movement overview">
      <div className="ov-movement-kpis">
        {[
          [
            'Match intensity',
            available ? intensity.toFixed(0) : '—',
            'm/min tracked',
            'Weighted across observed player time',
          ],
          [
            'Sprint efforts',
            available ? String(sprints) : '—',
            '',
            'All linked players · ≥12 km/h for ≥0.5 s',
          ],
          [
            'Fastest effort',
            loadPeak(fastest?.peak ?? null),
            'km/h',
            fastest ? `${fastest.name} · rolling 1-second peak` : 'No observed speed',
          ],
          ['Observed distance', loadDistance(distance), 'km', 'All linked players · gap estimates excluded'],
        ].map(([label, value, unit, note]) => (
          <div key={label}>
            <h3>{label}</h3>
            <strong>
              {value} <span>{unit}</span>
            </strong>
            <p>{note}</p>
          </div>
        ))}
      </div>
      <h3>Player movement ranking</h3>
      <p>Sorted by {sort === 'peak' ? 'peak speed' : sort === 'sprints' ? 'sprint efforts' : 'distance'} ↓</p>
      <div className="ov-movement-table">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              {(['peak', 'sprints', 'distance'] as const).map((key) => (
                <th key={key} aria-sort={sort === key ? 'descending' : 'none'}>
                  <button
                    type="button"
                    className="ui-btn"
                    data-variant="ghost"
                    data-size="sm"
                    onClick={() => setSort(key)}
                  >
                    {key === 'peak' ? 'Peak speed' : key === 'sprints' ? 'Sprints' : 'Distance'}
                    {sort === key ? ' ↓' : ''}
                  </button>
                </th>
              ))}
              <th>Tracked time</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((p, i) => (
              <tr key={p.id}>
                <td>
                  <div className="ov-movement-player">
                    <b>{i + 1}</b>
                    <Image unoptimized width={36} height={36} src={p.avatar} alt="" />
                    <i style={{ background: p.i < 2 ? '#c9f43b' : '#ff8a7a' }} />
                    <span>{p.name}</span>
                  </div>
                </td>
                <td>
                  <div className="ov-movement-speed">
                    <div>
                      <i
                        style={{
                          width: `${((p.peak ?? 0) / (fastest?.peak || 1)) * 100}%`,
                          background: p.i < 2 ? '#c9f43b' : '#ff8a7a',
                        }}
                      />
                    </div>
                    <span>{loadPeak(p.peak)} km/h</span>
                  </div>
                </td>
                <td>{p.seconds ? p.sprints : '—'}</td>
                <td>{p.distance != null ? loadDistance(p.distance) + ' km' : '—'}</td>
                <td>{p.seconds ? fmt(p.seconds) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>How intensity changed</h3>
      <p>
        30-second intervals · metres per tracked minute, weighted by observed player time. Gaps indicate
        insufficient tracking.
      </p>
      {available ? (
        <MovementWave
          key={scope}
          start={start}
          end={end}
          step={30}
          lanes={series.map((bins, team) => ({
            label: players
              .slice(team * 2, team * 2 + 2)
              .map((p) => p.name)
              .join(' / '),
            values: bins.map((b) => b.value),
          }))}
        />
      ) : linked > 0 ? (
        <p>No observed tracking in this selection.</p>
      ) : null}
      <footer>
        {linked} of 4 players linked ·{' '}
        {scope === 'all' ? 'Includes time between points.' : 'Aligned points only.'}
        {partial ? ' This analysis covers a sample.' : ''}
        {scope !== 'all' && excluded > 0 ? ` ${excluded} points have unavailable alignment.` : ''}
      </footer>
    </section>
  )
}
