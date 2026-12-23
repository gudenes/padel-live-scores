'use client'

import { useState } from 'react'
import ContextHint from '@/components/ContextHint'
import { zones, type PlayerTactics } from '@/lib/scouting/intelligence/player-tactics'
import css from './shot-court.module.css'

type Zone = (typeof zones)[number]
const labels = { t: 'T', middle: 'Middle', wide: 'Wide' }
const colors = { t: '#bce958', middle: '#68ccf5', wide: '#ffb963' }

export default function ServeCourt({ stats }: { stats: PlayerTactics }) {
  const [side, setSide] = useState<'left' | 'right'>('right')
  const [selected, setSelected] = useState<Zone | null>(null)
  const [hover, setHover] = useState<Zone | null>(null)
  const { placement, serves, won, doubleFaults } = stats
  const total = zones.reduce((sum, key) => sum + placement[key], 0)
  const highlighted = hover ?? selected
  const sign = side === 'right' ? 1 : -1
  const toggle = (zone: Zone) => setSelected((current) => (current === zone ? null : zone))
  const help =
    'The arrows illustrate possible serves from the selected side. T is near the centre line, middle is the centre of the service box, and wide is near the side glass. Percentages use only tagged serve targets or recorded serve bounces, pooled across both sides. Service points won includes all recorded service points.'
  return (
    <section className={css.panel} aria-label="Serve direction">
      <header>
        <h2>Serve direction</h2>
        <button className={css.help} type="button" aria-label="About Serve direction">
          i<ContextHint label="Serve direction" text={help} />
        </button>
        <small className={css.estimate}>{total ? 'Recorded placements' : 'Direction unrecorded'}</small>
      </header>
      <div className={css.layout}>
        <div className={css.diagram}>
          <svg
            viewBox="0 0 220 234"
            role="img"
            aria-label={
              'Serve guide from the ' + side + ' side. Illustrative paths to the opposite service box.'
            }
          >
            <rect width="220" height="234" rx="12" fill="#113733" />
            <rect x="58" y="13" width="104" height="208" fill="#20544d" />
            <rect x="58" y="45" width="104" height="144" fill="#28625a" />
            <path
              d="M58 13H162V221H58Z M58 45H162 M58 189H162 M110 42V192"
              fill="none"
              stroke="#e1f4ec"
              strokeOpacity=".8"
              strokeWidth="1.25"
            />
            <path d="M54 116H166" stroke="#fff" strokeWidth="2" />
            <path d="M57 119H163 M57 121H163" stroke="#a2c6bb" strokeWidth="1" strokeDasharray="1 2" />
            <text x="174" y="121" fill="#c6ddd6" fontSize="9" letterSpacing="1">
              NET
            </text>
            {zones.map((zone, i) => {
              const x = 110 - (sign * (i + 0.5) * 52) / 3
              const color = colors[zone]
              const labelY = 24 + i * 24
              const targetY = 55 + i * 10
              const active = highlighted === zone
              return (
                <g
                  key={zone}
                  className={css.lane}
                  data-muted={!!highlighted && !active}
                  onMouseEnter={() => setHover(zone)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => toggle(zone)}
                >
                  <rect
                    x={x - 8.5}
                    y="46"
                    width="17"
                    height="69"
                    fill={color}
                    opacity={active ? 0.4 : 0.13}
                  />
                  <path
                    d={'M' + (110 + sign * 25) + ' 205 L' + x + ' ' + targetY}
                    fill="none"
                    stroke={color}
                    strokeDasharray="4 3"
                    strokeWidth={active ? 2.5 : 1.55}
                    strokeLinecap="round"
                  />
                  <path
                    d={
                      'M' +
                      x +
                      ' ' +
                      targetY +
                      ' L' +
                      (x + sign * 4) +
                      ' ' +
                      (targetY + 7) +
                      ' L' +
                      (x - sign * 4) +
                      ' ' +
                      (targetY + 7) +
                      'Z'
                    }
                    fill={color}
                    transform={
                      'rotate(' +
                      (-sign * Math.atan(Math.abs(110 + sign * 25 - x) / (205 - targetY)) * 180) / Math.PI +
                      ' ' +
                      x +
                      ' ' +
                      targetY +
                      ')'
                    }
                  />
                  <path
                    d={'M' + x + ' ' + (targetY - 3) + ' L' + x + ' ' + labelY + ' H' + (110 - sign * 58)}
                    stroke={color}
                    strokeOpacity=".65"
                    fill="none"
                  />
                  <text
                    x={110 - sign * 64}
                    y={labelY + 3}
                    textAnchor={sign === 1 ? 'end' : 'start'}
                    fontSize="10"
                    fontWeight="600"
                    fill={color}
                  >
                    {labels[zone]}
                  </text>
                </g>
              )
            })}
            <circle cx={110 + sign * 25} cy="205" r="4.5" stroke="#fff" strokeWidth="1.4" fill="#113733" />
            <text
              x={110 + sign * 59}
              y="208"
              textAnchor={sign === 1 ? 'start' : 'end'}
              fill="#f3faf9"
              fontSize="9.5"
              fontWeight="600"
            >
              Server
            </text>
          </svg>
        </div>
        <div className={css.legend}>
          <div className={css.guideTitle}>Serve guide</div>
          <div className={css.sideChoice} role="group" aria-label="Illustrate a serve from">
            {(['left', 'right'] as const).map((s) => (
              <button type="button" key={s} onClick={() => setSide(s)} aria-pressed={s === side}>
                {s === 'left' ? 'Left' : 'Right'}
              </button>
            ))}
          </div>
          {zones.map((zone) => (
            <button
              key={zone}
              type="button"
              aria-pressed={selected === zone}
              aria-label={
                labels[zone] +
                (total ? ', ' + placement[zone] + ' of ' + total + ' tagged serves' : ' serve illustration')
              }
              data-highlight={highlighted === zone}
              onMouseEnter={() => setHover(zone)}
              onMouseLeave={() => setHover(null)}
              onClick={() => toggle(zone)}
            >
              <i style={{ background: colors[zone] }} />
              <span>{labels[zone]}</span>
              <small>{total ? placement[zone] : ''}</small>
              <b>{total ? Math.round((placement[zone] * 100) / total) + '%' : '—'}</b>
            </button>
          ))}
          <div className={css.service}>
            <small>Service points won</small>
            <div>
              <b>{serves ? Math.round((100 * won) / serves) + '%' : '—'}</b>
              {!!serves && (
                <small>
                  {won} / {serves}
                </small>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className={css.note}>
        <span>{total ? total + ' placements · Both sides' : 'Illustration only · No placements tagged'}</span>
        <span>
          {serves ? doubleFaults + ' double fault' + (doubleFaults === 1 ? '' : 's') : 'No service points'}
        </span>
      </div>
    </section>
  )
}
