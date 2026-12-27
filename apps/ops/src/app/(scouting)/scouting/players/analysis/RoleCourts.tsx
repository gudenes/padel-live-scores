'use client'
import { useState } from 'react'
import { profileZones as zones } from './profile-zones.mjs'
import { mappedTime, totalTime } from './movementDuration'
import type { Movement, Role } from '@/lib/scouting/intelligence/profile-analysis'
import css from './analysis.module.css'

export const zoneColors = ['#c5ef63', '#e8bd5c', '#83b4a5']
type CourtProps = {
  name: string
  seconds: number[]
  percentages: string[]
  active: number | null
  pinned: number | null
  onHover: (index: number | null) => void
  onPin: (index: number) => void
}
export function DistributionCourt({
  name,
  seconds,
  percentages,
  active,
  pinned,
  onHover,
  onPin,
}: CourtProps) {
  return (
    <svg
      viewBox="0 0 216 216"
      role="group"
      aria-label={name + ' court distribution'}
      onPointerLeave={() => onHover(null)}
    >
      <rect x="8" y="8" width="200" height="200" fill="#f3f6ed" />
      {zones.map(({ key, label, near, far }, i) => {
        const y = 8 + 20 * near,
          h = (far - near) * 20
        const title =
          label +
          ' · ' +
          percentages[i] +
          ' · ' +
          totalTime(seconds[i]) +
          ' · ' +
          near +
          '–' +
          far +
          ' m from net'
        return (
          <g
            key={key}
            role="button"
            aria-label={title}
            aria-pressed={pinned === i}
            tabIndex={0}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHover(i)
            }}
            onFocus={() => onHover(i)}
            onBlur={() => onHover(null)}
            onClick={() => onPin(i)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault()
                onPin(i)
              }
            }}
          >
            <rect
              x="8"
              y={y}
              width="200"
              height={h}
              fill={zoneColors[i]}
              opacity={active === null ? 0.84 : active === i ? 1 : 0.32}
            />
            {i < 2 && (
              <path
                d={'M108 ' + y + 'v' + h + ' M8 ' + (y + h) + 'h200'}
                stroke="white"
                strokeWidth="1.6"
                fill="none"
              />
            )}
            <g dominantBaseline="central" fill="#18322b">
              <text x="17" y={y + h / 2} fontSize="12.5" fontWeight="600">
                {label}
              </text>
              <text x="199" y={y + h / 2} fontSize="19" fontWeight="700" textAnchor="end">
                {percentages[i]}
              </text>
            </g>
            <rect
              x="9"
              y={y + 1}
              width="198"
              height={h - 2}
              fill="transparent"
              stroke={active === i ? '#204137' : 'none'}
              strokeWidth="2"
            />
          </g>
        )
      })}
      <rect x="8" y="8" width="200" height="200" fill="none" stroke="#718367" pointerEvents="none" />
      <path d="M3 8H213" stroke="#23392f" strokeWidth="3" pointerEvents="none" />
    </svg>
  )
}

type Sample = Role
const sum = (sample: Sample) => sample.seconds.reduce((a, b) => a + b, 0)
const share = (sample: Sample, i: number) => (sum(sample) ? (100 * sample.seconds[i]) / sum(sample) : 0)
const duration = (s: number) => (s >= 3600 ? totalTime(s) : mappedTime(s))
const number = (n: number) => n.toLocaleString('en')
export default function RoleCourts({ data }: { data: Movement }) {
  const [solo, setSolo] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [pin, setPin] = useState<number | null>(null)
  const { serving, returning } = solo ? data.personal : data.team
  const active = pin ?? hover
  const selected = active ?? 0
  const difference = share(serving, selected) - share(returning, selected)
  function pick(i: number) {
    setPin(pin === i ? null : i)
    setHover(null)
  }
  function court(name: string, sample: Sample) {
    return (
      <div className={css.roleCourt}>
        <div className={css.sideHeading}>
          <h3>{name}</h3>
          <span>{duration(sum(sample))}</span>
        </div>
        <div className={css.zoneCourt}>
          <span>NET</span>
          <DistributionCourt
            name={name}
            seconds={sample.seconds}
            percentages={sample.seconds.map((_, i) =>
              sum(sample) ? share(sample, i).toFixed(1) + '%' : '—',
            )}
            active={active}
            pinned={pin}
            onHover={setHover}
            onPin={pick}
          />
          <span>BACK GLASS</span>
        </div>
        <div className={css.coverage}>
          {number(sample.tracked)} of {number(sample.points)} points tracked
        </div>
      </div>
    )
  }
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setPin(null)
          setHover(null)
        }
      }}
    >
      <div className={css.splitHead}>
        <div>
          <h3>Time by zone</h3>
          <p>
            {solo
              ? 'Only points where the player served or hit the return.'
              : 'All tracked points where The pair served or received.'}
          </p>
        </div>
        <div role="group" aria-label="Point selection" className={css.metrics}>
          <button type="button" aria-pressed={!solo} onClick={() => setSolo(false)}>
            The pair
          </button>
          <button type="button" aria-pressed={solo} onClick={() => setSolo(true)}>
            Player only
          </button>
        </div>
      </div>
      <div className={css.splitGrid} key={String(solo)}>
        {court('Serving', serving)}
        <div className={css.comparison}>
          <div className={css.compareHead}>
            <span>From net</span>
            <span>Serving</span>
            <span>Returning</span>
          </div>
          {zones.map(({ key, label, near, far }, i) => (
            <button
              type="button"
              key={key}
              aria-pressed={pin === i}
              data-active={active === i}
              onClick={() => pick(i)}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setHover(i)
              }}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              <span>
                <i style={{ background: zoneColors[i] }} />
                {label}
                <small>
                  {near}–{far} m
                </small>
              </span>
              {[serving, returning].map((s, j) => (
                <span key={j}>
                  <b>{duration(s.seconds[i])}</b>
                  <small>{number(s.entries[i])} entries</small>
                </span>
              ))}
            </button>
          ))}
          {sum(serving) > 0 && sum(returning) > 0 && (
            <div className={css.insight} aria-live="polite">
              <b>{zones[selected].label} share</b>
              <span>
                {Math.abs(difference).toFixed(1)} percentage points higher when{' '}
                {difference > 0 ? 'serving' : 'returning'}
              </span>
            </div>
          )}
        </div>
        {court('Returning', returning)}
      </div>
      <div className={css.note}>
        <span>
          Each court shows the player’s share of tracked point time. Estimated entries require a 0.5 s stay.
        </span>
        <span>Lab Vision estimates</span>
      </div>
    </div>
  )
}
