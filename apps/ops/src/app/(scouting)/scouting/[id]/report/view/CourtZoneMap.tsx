import { MOVEMENT_ZONES } from '@/lib/scouting/court-zones'

// Give the leftover percentage points to the largest remainders so the three labels add to 100.
export function zoneShares(seconds: number[]) {
  const total = seconds.reduce((sum, t) => sum + t, 0)
  if (!total) return { total, percentages: seconds.map(() => '—') }
  const exact = seconds.map((t) => (100 * t) / total)
  const whole = exact.map(Math.floor)
  const leftover = 100 - whole.reduce((sum, n) => sum + n, 0)
  const order = exact.map((n, i) => ({ i, fraction: n - whole[i] })).sort((a, b) => b.fraction - a.fraction)
  for (const { i } of order.slice(0, leftover)) whole[i]++
  return { total, percentages: whole.map((n) => n + '%') }
}

const clockLabel = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const names = MOVEMENT_ZONES.map((z) => z.label),
  colors = ['#c5ef63', '#e8bd5c', '#83b4a5']
export default function CourtZoneMap({ seconds, compact = false }: { seconds: number[]; compact?: boolean }) {
  const { total, percentages } = zoneShares(seconds),
    percentage = (i: number) => percentages[i]
  return (
    <div className={compact ? 'mv-zone-layout mv-zone-compact' : 'mv-zone-layout'}>
      <svg
        className="mv-court"
        viewBox={compact ? '16.6 223.6 226.8 226.8' : '0 0 260 460'}
        role="img"
        aria-label={`Court zone distribution: ${names.map((n, i) => `${n} ${percentage(i)}`).join(', ')}`}
      >
        <rect x="25" y="22" width="210" height="420" rx="5" fill="#eff2ec" stroke="#b7c2b2" strokeWidth="2" />
        <text x="130" y="95" textAnchor="middle" fill="#788573" fontSize="12">
          Opponent half
        </text>
        <text x="130" y="112" textAnchor="middle" fill="#788573" fontSize="10">
          court context
        </text>
        {[
          { y: 232, h: 105 },
          { y: 337, h: 42 },
          { y: 379, h: 63 },
        ].map((z, i) => (
          <g key={i}>
            <rect x="26" y={z.y} width="208" height={z.h} fill={colors[i]} opacity={total ? 1 : 0.25} />
            <text
              x="130"
              y={i === 0 ? 270 : z.y + z.h / 2 - 1}
              textAnchor="middle"
              fontWeight="700"
              fontSize="17"
              fill="#223322"
            >
              {percentage(i)}
            </text>
            <text
              x="130"
              y={i === 0 ? 285 : z.y + z.h / 2 + 15}
              textAnchor="middle"
              fontSize="10"
              fill="#223322"
            >
              {names[i]}
            </text>
          </g>
        ))}
        <path
          d="M25 169H235 M130 169V232 M25 295H235 M130 232V295"
          stroke="white"
          strokeWidth="2"
          fill="none"
        />
        <path d="M17 232H243" stroke="#253b32" strokeWidth="4" />
        <rect x="108" y="222" width="44" height="20" rx="4" fill="#253b32" />
        <text x="130" y="236" textAnchor="middle" fill="white" fontSize="10">
          NET
        </text>
      </svg>
      <div className="mv-zone-legend">
        <p>Player’s half, normalized across changes of ends.</p>
        {names.map((n, i) => (
          <div key={n}>
            <span style={{ background: colors[i] }} />
            <section>
              <strong>
                {n} · {MOVEMENT_ZONES[i].near}–{MOVEMENT_ZONES[i].far} m
              </strong>
              <small>from the net</small>
            </section>
            <b>
              {percentage(i)}
              <small>{clockLabel(seconds[i])}</small>
            </b>
          </div>
        ))}
        <p>
          {total ? `${clockLabel(total)} known zone time` : 'No valid zone observations in this selection.'}
        </p>
        <small>Zone boundaries are not service lines.</small>
      </div>
    </div>
  )
}

export function DistributionCourt({
  name,
  seconds,
  percentages,
  active,
  pinned,
  onHover,
  onPin,
}: {
  name: string
  seconds: number[]
  percentages: string[]
  active: number | null
  pinned: number | null
  onHover: (i: number | null) => void
  onPin: (i: number) => void
}) {
  return (
    <svg
      className="mv-half-court mc-distribution"
      viewBox="12 212 216 216"
      role="group"
      aria-label={name + ' court distribution'}
      onPointerLeave={() => onHover(null)}
    >
      <rect x="20" y="220" width="200" height="200" fill="#f3f6ed" />
      {MOVEMENT_ZONES.map(({ key, near, far, label }, i) => {
        const y = 220 + near * 20,
          height = (far - near) * 20
        const title =
          label +
          ' · ' +
          percentages[i] +
          ' · ' +
          clockLabel(seconds[i]) +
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
              if (e.pointerType !== 'touch') onHover(i)
            }}
            onClick={() => onPin(i)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onPin(i)
              }
            }}
          >
            <title>{title}</title>
            <rect
              x="20"
              y={y}
              width="200"
              height={height}
              fill={colors[i]}
              opacity={active === null ? 0.83 : active === i ? 1 : 0.35}
            />
            {i < 2 && (
              <path
                d={'M120 ' + y + 'v' + height + ' M20 ' + (y + height) + 'h200'}
                stroke="white"
                strokeWidth="1.6"
                fill="none"
              />
            )}
            <g fill="#18322b" dominantBaseline="central">
              <text x="30" y={y + height / 2} fontSize="13" fontWeight="600">
                {label}
              </text>
              <text x="210" y={y + height / 2} fontSize="21" fontWeight="700" textAnchor="end">
                {percentages[i]}
              </text>
            </g>
            <rect
              x="21"
              y={y + 1}
              width="198"
              height={height - 2}
              fill="transparent"
              stroke={active === i ? '#23392f' : 'none'}
              strokeWidth="2"
            />
          </g>
        )
      })}
      <rect x="20" y="220" width="200" height="200" fill="none" stroke="#718367" pointerEvents="none" />
      <path d="M15 220H225" stroke="#23392f" strokeWidth="3" pointerEvents="none" />
    </svg>
  )
}
