import type { updates } from './updates'
import css from './home.module.css'

type Area = (typeof updates)[number]['area']

// Small, self-contained product demos. Values mirror the two modes in each release note.
export function Preview({ area, mode }: { area: Area; mode?: number }) {
  const shots = area === 'Shot Explorer'
  const sort = area === 'Players'
  return (
    <span className={css.preview} data-mode={mode} aria-hidden>
      <svg viewBox="0 0 156 102" fill="none" focusable="false">
        {shots ? (
          <g>
            <rect x="4" y="5" width="148" height="92" rx="10" fill="#115f62" />
            <path d="M13 14H143V80H13ZM32 14V80M124 14V80M32 47H124" stroke="#bce6ce" strokeWidth="1.1" />
            <path d="M78 11V83" stroke="white" strokeWidth="2" />
            <g fill="#c1fa58" stroke="#173c36" strokeWidth="1.3">
              <circle cx="25" cy="62" r="5" />
              <circle cx="55" cy="30" r="5" />
            </g>
            <g fill="#ff987e" stroke="#173c36" strokeWidth="1.3">
              <circle cx="129" cy="35" r="5" />
              <circle cx="112" cy="65" r="5" />
            </g>
            <path
              className={css.path}
              d="M29 60L123 35L59 32L110 62L34 20"
              stroke="#faffd6"
              strokeWidth="1.8"
              strokeDasharray="4 3"
            />
            <circle cx="34" cy="20" r="3.3" fill="#edff51" />
            <path d="M15 88H141" stroke="#80b1a9" strokeWidth="3" strokeLinecap="round" />
            <path
              className={css.playhead}
              d="M15 88H119"
              stroke="#b8f754"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        ) : (
          <g>
            <rect x="4" y="5" width="148" height="92" rx="10" fill="#fbfcf8" />
            <text x="15" y="23" fill="#2c4039" fontWeight="680" fontSize="11">
              {sort ? 'Win rate ↓' : 'Rally pace'}
            </text>
            <text x="141" y="23" textAnchor="end" fill="#53645f" fontSize="10" className={css.first}>
              {sort ? '0–4 shots' : '1–4 shots'}
            </text>
            <text x="141" y="23" textAnchor="end" fill="#53645f" fontSize="10" className={css.second}>
              20+ shots
            </text>
            {[0, 1].map((i) => {
              const x = sort ? [60, 50] : [70, 30],
                y = sort ? [45, 75] : [40, 60]
              const color = i ? '#fb8b77' : '#a6db42'
              return (
                <g key={i} transform={'translate(0 ' + (43 + i * 29) + ')'}>
                  <g className={sort ? (i ? css.up : css.down) : undefined}>
                    <circle cx="23" r="10" fill={i ? '#ffe3db' : '#e3f7b7'} />
                    <text x="23" y="3.7" textAnchor="middle" fontSize="11" fill="#243421" fontWeight="700">
                      {i ? 'B' : 'A'}
                    </text>
                    <rect x="40" y="-5" width="70" height="10" rx="3" fill="#edf0eb" />
                    {[x, y].map((series, j) => (
                      <g key={j} className={j ? css.second : css.first}>
                        <rect x="40" y="-5" width={0.7 * series[i]} height="10" rx="3" fill={color} />
                        <text x="141" y="4" textAnchor="end" fontSize="12" fontWeight="650" fill="#263832">
                          {series[i]}%
                        </text>
                      </g>
                    ))}
                  </g>
                </g>
              )
            })}
          </g>
        )}
      </svg>
    </span>
  )
}
