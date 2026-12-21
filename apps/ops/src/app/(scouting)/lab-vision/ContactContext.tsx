import { contexts } from '@/lib/vision-taxonomy'

export function ContactContext({
  shot,
  value,
  change,
  disabled,
}: {
  shot: string
  value: string
  change: (v: string) => void
  disabled: boolean
}) {
  if (shot === 'Serve') return null
  return (
    <label>
      Shot detail{' '}
      <select
        className="ui-select"
        value={value}
        onChange={(e) => change(e.target.value)}
        disabled={disabled}
      >
        {contexts
          .filter((v) => v !== 'Slice' || shot === 'Groundstroke')
          .map((v) => (
            <option value={v} key={v}>
              {v === 'Standard' ? 'No additional detail' : v}
            </option>
          ))}
      </select>
    </label>
  )
}
