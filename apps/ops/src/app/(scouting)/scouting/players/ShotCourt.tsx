'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { shots, type Shot } from '@/lib/scouting/shots'
import { shotColor } from '@/lib/scouting/shot-colors'
import type { ProfileLocation } from '@/lib/scouting/intelligence/profile-locations'
import ContextHint from '@/components/ContextHint'
import css from './shot-court.module.css'

export type CourtSource = {
  player: string
  competition?: string
  year: string
  href: (location: ProfileLocation) => string
}
const scope =
  'Player position at contact, facing the net. Estimates from published Lab Vision tracking. Only classified shots with usable coordinates are plotted. Select a shot type to isolate it or open a dot to review the point.'

type Marker = {
  x: number
  y: number
  index: number
  label: string
  color: string
  url?: string
  muted: boolean
}
export function HalfCourt({
  markers,
  label,
  focused,
  setFocused,
  onSelect,
  children,
}: {
  markers: Marker[]
  label: string
  focused: number | null
  setFocused: (index: number | null) => void
  onSelect?: (index: number) => void
  children?: ReactNode
}) {
  const count = markers.length
  return (
    <div className={css.diagram}>
      <svg
        viewBox="0 0 220 234"
        role="group"
        aria-label={label + (count ? '. Use arrow keys to browse points and Enter to select a point.' : '')}
      >
        <rect width="220" height="234" rx="12" fill="#113733" />
        <rect x="10" y="17" width="200" height="200" rx="1" fill="#20544d" />
        <path d="M10 17H210V156H10Z" fill="#28625a" />
        {children}
        <path
          d="M10 17V217H210V17M110 17V160M10 156H210"
          stroke="#e1f4ec"
          strokeOpacity=".78"
          strokeWidth="1.25"
          fill="none"
        />
        <path d="M7 16H213" stroke="#fff" strokeWidth="2" />
        <path d="M9 19H211M9 21H211" stroke="#a2c6bb" strokeWidth="1" strokeDasharray="1 2" />
        <g fill="#c6ddd6" fontSize="8.5" letterSpacing="1.2" textAnchor="middle" fontWeight="600">
          <text x="110" y="11">
            NET
          </text>
          <text x="110" y="229">
            BACK GLASS
          </text>
        </g>
        {markers.map(({ label, color, x, y, index, url, muted }, i) => (
          <a
            key={index}
            href={url}
            role={onSelect ? 'button' : undefined}
            onClick={onSelect ? () => onSelect(index) : undefined}
            aria-label={label + ' ' + (i + 1) + ' of ' + count + (onSelect ? ', select shot' : ', review point')}
            tabIndex={i === 0 ? 0 : -1}
            onKeyDown={(e) => {
              if (onSelect && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                onSelect(index)
                return
              }
              const step =
                e.key === 'ArrowRight' || e.key === 'ArrowDown'
                  ? 1
                  : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                    ? -1
                    : 0
              if (!step) return
              e.preventDefault()
              e.currentTarget
                .closest('svg')
                ?.querySelectorAll<SVGAElement>('a')
                [(i + step + count) % count]?.focus()
            }}
            className={css.dot}
            onMouseEnter={() => setFocused(index)}
            onMouseLeave={() => setFocused(null)}
            onFocus={() => setFocused(index)}
            onBlur={() => setFocused(null)}
            data-muted={muted}
          >
            <title>{label}{onSelect ? '' : ' · Open point ↗'}</title>
            <circle
              cx={10 + x * 20}
              cy={217 - y * 20}
              r={focused === index ? 5.4 : 3.3}
              fill={color}
              stroke="#fff"
              strokeWidth={focused === index ? 1.8 : 0.75}
            />
          </a>
        ))}
      </svg>
    </div>
  )
}

export function ShotCourt({ locations, href }: { locations: ProfileLocation[]; href: CourtSource['href'] }) {
  const [selected, setSelected] = useState<Shot | null>(null)
  const [hover, setHover] = useState<Shot | null>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)
  const totals = new Map<Shot, number>()
  for (const { shot } of locations) totals.set(shot, (totals.get(shot) ?? 0) + 1)
  const types = [...totals].sort((a, b) => b[1] - a[1])
  const matches = new Set(locations.map((p) => p.manual + ':' + p.match)).size
  const highlighted = focused !== null ? locations[focused].shot : (selected ?? hover)
  const visible = locations
    .map((p, index) => ({ ...p, index }))
    .filter((p) => !selected || p.shot === selected)
  const current = focused === null ? null : locations[focused]
  const count = visible.length
  return (
    <>
      <div className={css.layout}>
        <HalfCourt
          label="Player half of the court"
          focused={focused}
          setFocused={setFocused}
          markers={visible.map(({ shot, x, y, index }) => ({
            index,
            x,
            y,
            label: shots[shot] + ', shot',
            color: shotColor(shot),
            url: href(locations[index]),
            muted: highlighted !== null && highlighted !== shot,
          }))}
        />
        <div className={css.legend}>
          <button
            type="button"
            className={css.all}
            onClick={() => {
              setSelected(null)
              setHover(null)
            }}
            aria-pressed={selected === null}
          >
            All mapped shots <b>{locations.length}</b>
          </button>
          <div className={css.types}>
            {(expanded ? types : types.slice(0, 5)).map(([shot, n]) => (
              <button
                type="button"
                key={shot}
                aria-label={
                  shots[shot] +
                  ', ' +
                  n +
                  ' of ' +
                  locations.length +
                  ' mapped shots, ' +
                  (Math.round((n / locations.length) * 100) || '<1') +
                  '%'
                }
                data-highlight={highlighted === shot}
                aria-pressed={selected === shot}
                onClick={() => {
                  setSelected(selected === shot ? null : shot)
                  setHover(null)
                }}
                onMouseEnter={() => setHover(shot)}
                onMouseLeave={() => setHover(null)}
              >
                <i style={{ background: shotColor(shot) }} />
                <span>{shots[shot]}</span>
                <small>{n}</small>
                <b>{Math.round((n / locations.length) * 100) || '<1'}%</b>
              </button>
            ))}
          </div>
          {types.length > 5 && (
            <button
              type="button"
              className={css.more}
              aria-expanded={expanded}
              onClick={() => {
                setExpanded(!expanded)
                if (expanded) setSelected(null)
              }}
            >
              {expanded ? 'Show fewer ↑' : 'All ' + types.length + ' types ↓'}
            </button>
          )}
        </div>
      </div>
      <div className={css.note} aria-live="polite">
        {current
          ? shots[current.shot] + ' · Open point ↗'
          : selected
            ? shots[selected] + ' · ' + count + ' of ' + locations.length + ' mapped'
            : matches + ' tracked match' + (matches === 1 ? '' : 'es')}
        <span>Estimated positions at contact</span>
      </div>
    </>
  )
}

function useCourtMap(source: CourtSource) {
  const [locations, setLocations] = useState<ProfileLocation[] | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const player = source?.player,
    competition = source?.competition,
    year = source?.year
  useEffect(() => {
    if (!player || year === undefined) return
    const controller = new AbortController()
    const params = new URLSearchParams({ player, year, shotLocations: '1' })
    new URLSearchParams(competition).forEach((v,k)=>params.set(k,v))
    fetch('/api/internal/scouting-intelligence?' + params, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const data = await r.json()
        if (!Array.isArray(data.locations)) throw Error()
        if (!controller.signal.aborted) setLocations(data.locations)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [player, year, competition, retry])

  return {
    locations,
    error,
    reload: () => {
      setError(false)
      setRetry((v) => v + 1)
    },
  }
}
export default function CourtPanel({ source, children }: { source: CourtSource; children: ReactNode }) {
  const { locations, error, reload } = useCourtMap(source)
  const [mix, setMix] = useState(false)
  const available = !!locations?.length
  const showingMix = mix || error || locations?.length === 0
  return (
    <section className={css.panel} aria-label="Shot selection">
      <header>
        <h2>Shot selection</h2>
        <button type="button" className={css.help} aria-label="About Shot selection">
          i
          <ContextHint
            label="Shot selection"
            text={
              showingMix
                ? 'All tagged rally shots, including returns and finishing shots. Excludes serves and unclassified touches. Finishing shots may be overrepresented.'
                : scope
            }
          />
        </button>
        {available && (
          <div className={css.switcher}>
            <button type="button" aria-pressed={!mix} onClick={() => setMix(false)}>
              Court
            </button>
            <button type="button" aria-pressed={mix} onClick={() => setMix(true)}>
              Shot mix
            </button>
          </div>
        )}
      </header>
      {showingMix ? (
        <>
          {children}
          {error ? (
            <div className={css.note} role="alert">
              Court unavailable.{' '}
              <button type="button" onClick={reload}>
                Retry
              </button>
            </div>
          ) : (
            !available && <div className={css.note}>No mapped shots for this period.</div>
          )}
        </>
      ) : locations ? (
        <ShotCourt locations={locations} href={source.href} />
      ) : (
        <div className={css.loading} role="status">
          Loading shot positions…
        </div>
      )}
    </section>
  )
}
