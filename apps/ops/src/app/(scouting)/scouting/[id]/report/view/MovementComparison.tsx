'use client'
import Image from 'next/image'
import { useMemo, useState } from 'react'
import type { MovementScope } from '@/lib/scouting/movement-report'
import { loadDistance, loadPeak } from '@/lib/scouting/movement-load'
import { MOVEMENT_ZONES } from '@/lib/scouting/court-zones'
import { DistributionCourt, zoneShares } from './CourtZoneMap'
import { HalfCourt } from './CourtHeatmap'
import './movement-comparison.css'

const phases = [
  ['all', 'All'],
  ['serving', 'Serving'],
  ['returning', 'Returning'],
] as const
export const courtModes = ['Heatmap', 'Court distribution'] as const
export type CourtMode = (typeof courtModes)[number]
function duration(t: number) {
  return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
}
type Props = {
  mode?: CourtMode
  players: { name: string; id: string; avatar: string }[]
  view: MovementScope
  scope: string
  selected?: number
  onPlayer: (i: number) => void
}
export default function MovementComparison({ players, view, scope, selected, onPlayer, mode }: Props) {
  const [localMode, setLocalMode] = useState<CourtMode>('Heatmap')
  const display = mode ?? localMode
  const distribution = display === 'Court distribution'
  const [hoverZone, setHoverZone] = useState<number | null>(null)
  const [pinZone, setPinZone] = useState<number | null>(null)
  const zone = hoverZone ?? pinZone
  const zoneInfo = zone == null ? null : MOVEMENT_ZONES[zone]
  const [phase, setPhase] = useState<(typeof phases)[number][0]>('all')
  const [hover, setHover] = useState<string | null>(null),
    [pinned, setPinned] = useState<string | null>(null)
  const active = hover ?? pinned
  const columns = useMemo(
    () =>
      players.map((p, i) => {
        const row = view.rows.find((r) => r.i === i)
        const value = phase === 'all' ? row : row?.[phase]
        return { p, i, value, ...zoneShares(value?.zones ?? []) }
      }),
    [phase, players, view.rows],
  )
  // A colour has the same meaning on every court even when coverage differs.
  const maxShare = useMemo(
    () =>
      Math.max(
        0,
        ...columns.map(({ value: v }) => (v?.total ? Math.max(...Object.values(v.heat)) / v.total : 0)),
      ),
    [columns],
  )
  const [x, y] = (active ?? '0,10').split(',').map(Number)
  const title = scope === 'all' ? 'Full match' : 'Set ' + scope
  return (
    <section className="mc-compare" aria-label="Player positioning">
      <div className="mc-toolbar">
        {!mode && (
          <div role="group" aria-label="Court view" className="mc-switch">
            {courtModes.map((label) => (
              <button
                type="button"
                className="ui-btn"
                data-size="sm"
                key={label}
                aria-pressed={display === label}
                data-variant={display === label ? 'primary' : 'ghost'}
                onClick={() => setLocalMode(label)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <span>
          {title} ·{' '}
          {phase === 'all'
            ? scope === 'all'
              ? 'All observed play and time between points'
              : 'Scouted points'
            : 'Points where each player’s team ' + (phase === 'serving' ? 'served' : 'returned')}
        </span>
        <div role="group" aria-label="Point role" className="mc-switch">
          {phases.map(([id, label]) => (
            <button
              type="button"
              className="ui-btn"
              data-size="sm"
              data-variant={phase === id ? 'primary' : 'ghost'}
              key={id}
              aria-pressed={phase === id}
              onClick={() => setPhase(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mc-columns" key={phase + scope}>
        {columns.map(({ p, i, value: v, total: zoneTime, percentages }) => {
          const seconds = active && v ? (v.heat[active] ?? 0) : 0
          return (
            <article key={p.id} className="mc-column" aria-label={p.name} data-team={i < 2 ? 'a' : 'b'}>
              <button
                className="ui-btn mc-name"
                type="button"
                data-variant="ghost"
                data-size="sm"
                aria-pressed={selected == null ? undefined : selected === i}
                disabled={!v}
                onClick={() => onPlayer(i)}
              >
                <Image unoptimized width={32} height={32} src={p.avatar} alt="" />
                <span>{p.name}</span>
                <span aria-hidden="true">{selected === i ? '✓' : selected == null ? '↗' : ''}</span>
              </button>
              <dl>
                <div>
                  <dt>Distance</dt>
                  <dd>
                    {loadDistance(v?.distance ?? null)} <small>km</small>
                  </dd>
                </div>
                <div>
                  <dt>Peak speed</dt>
                  <dd>
                    {loadPeak(v?.peak ?? null)} <small>km/h</small>
                  </dd>
                </div>
              </dl>
              {v && (distribution ? zoneTime : v.total) ? (
                <div className="mc-map" key={display}>
                  {distribution ? (
                    <>
                      <DistributionCourt
                        name={p.name}
                        seconds={v.zones}
                        percentages={percentages}
                        active={zone}
                        pinned={pinZone}
                        onHover={setHoverZone}
                        onPin={(i) => setPinZone(pinZone === i ? null : i)}
                      />
                      <div className="mc-value" data-active={zone !== null}>
                        {zone === null
                          ? duration(zoneTime) + ' in zones'
                          : zoneInfo?.label + ' · ' + duration(v.zones[zone])}
                      </div>
                    </>
                  ) : (
                    <>
                      <HalfCourt
                        compact
                        label={p.name + ' position heatmap'}
                        cells={v.heat}
                        max={maxShare * v.total}
                        active={active}
                        setHover={setHover}
                        setSelected={(key) => setPinned(pinned === key ? null : key)}
                      />
                      <div className="mc-value" data-active={!!active}>
                        {active
                          ? seconds.toFixed(1) + ' s · ' + ((seconds / v.total) * 100).toFixed(1) + '%'
                          : duration(v.total) + ' mapped'}
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="mc-empty">{v ? 'No positions observed' : 'No linked track'}</div>
              )}
            </article>
          )
        })}
      </div>
      <div className="mc-note">
        {distribution ? (
          <>
            <span>
              {zoneInfo
                ? zoneInfo.label + ' · ' + zoneInfo.near + '–' + zoneInfo.far + ' m from net'
                : 'Hover or tap a zone to compare time across all four players.'}
            </span>
            {pinZone !== null && (
              <button
                type="button"
                className="ui-btn"
                data-size="sm"
                data-variant="ghost"
                onClick={() => {
                  setPinZone(null)
                  setHoverZone(null)
                }}
              >
                Clear zone
              </button>
            )}
          </>
        ) : (
          <>
            <span className="mc-scale">
              Less time
              <i />
              More time
            </span>
            <span>
              {active
                ? x + '–' + (x + 1) + ' m across · ' + (y - 10) + '–' + (y - 9) + ' m from net'
                : 'Hover or tap a cell to compare all four players.'}
            </span>
            {pinned && (
              <button
                type="button"
                className="ui-btn"
                data-size="sm"
                data-variant="ghost"
                onClick={() => {
                  setPinned(null)
                  setHover(null)
                }}
              >
                Clear cell
              </button>
            )}
          </>
        )}
      </div>
      <small>
        Net at the top · Both ends combined.{' '}
        {distribution
          ? 'Zones use distance from the net and can include time beyond the sidelines. The heatmap only counts positions inside the court.'
          : 'Colors show each cell’s share of mapped time on the same scale.'}{' '}
        Only complete one-second observations are mapped.
      </small>
    </section>
  )
}
