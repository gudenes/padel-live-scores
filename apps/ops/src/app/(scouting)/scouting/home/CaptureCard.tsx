import { captureBreakdown, type Capture } from './capture-totals'
import css from './home.module.css'
export function CaptureNumber({ capture: c }: { capture: Capture | null }) {
  const data = c?.reports ? captureBreakdown(c) : null
  return (
    <div className={css.captureNumber}>
      <strong>
        {data
          ? data.tracking
            ? '≈' + (data.total / 1e6).toFixed(1) + 'M'
            : Math.round(data.fields).toLocaleString('en-US')
          : '—'}
      </strong>
      <span>
        {data?.tracking ? 'Estimated average' : data ? 'Average per match' : 'No reports available'}
      </span>
    </div>
  )
}
