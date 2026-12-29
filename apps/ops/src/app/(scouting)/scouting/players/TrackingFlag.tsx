import css from './tracking-metrics.module.css'

export function TrackingFlag({ coverage, dark }: { coverage?: string; dark?: boolean }) {
  return (
    <div className={css.notice} data-dark={dark}>
      <span className={css.badge}>
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M3 14V2m0 1q2-2 5 0t5 0v6q-2 2-5 0T3 9"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Pending validation
      </span>
      <span>Limited tracking coverage</span>
      {coverage && <span className={css.sample}>{coverage}</span>}
    </div>
  )
}
