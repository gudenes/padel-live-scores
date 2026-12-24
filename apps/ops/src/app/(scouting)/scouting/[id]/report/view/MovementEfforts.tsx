'use client'
import { useState, useMemo, useRef } from 'react'
import { defaultCamera } from './court-density'
import SprintCourt from './SprintCourt'
import CourtSurface, { type SurfaceSelection } from './CourtSurface'
import { effortChart } from '@/lib/scouting/movement-report'
import { loadPeak, loadDistance, type Load } from '@/lib/scouting/movement-load'
import type { MotionSample } from '@/lib/scouting/movement-efforts'
import type { intensityBins } from '@/lib/scouting/movement-series'
import MovementWave, { type Lane } from './MovementWave'

type Props = {
  heat?: Record<string, number>
  saved?: Omit<ReturnType<typeof effortChart>, 'peaks'> & { peaks?: ReturnType<typeof effortChart>['peaks'] }
  density?: boolean
  surface?: SurfaceSelection
  onPaths?: () => void
  load?: Load
  interval: string
  motion: MotionSample[]
  windows?: { start: number; end: number }[]
  start: number
  end: number
  intensity: ReturnType<typeof intensityBins>
  events: { time: number; number: number; converted: boolean; role: 'saving' | 'winning' }[]
}
// Restore empty columns omitted from the saved 420-column extrema. The final endpoint
// belongs to the last column. Braking is shown as magnitude, as in the KPI above.
export function accelerationLanes(v: Pick<ReturnType<typeof effortChart>, 'first' | 'last' | 'bins'>) {
  const step = Math.max(1, v.last - v.first) / 420
  const count = Math.min(420, Math.max(1, Math.ceil((v.last - v.first) / step)))
  const lanes: Lane[] = ['Acceleration', 'Braking'].map((label) => ({
    label,
    values: Array(count).fill(null),
  }))
  for (const b of v.bins) {
    const i = Math.min(count - 1, Math.floor(((b.time - v.first) / Math.max(1, v.last - v.first)) * 420))
    lanes[0].values[i] = Math.max(0, lanes[0].values[i] ?? 0, b.max)
    lanes[1].values[i] = Math.max(0, lanes[1].values[i] ?? 0, -b.min)
  }
  return { lanes, step }
}

export default function MovementEfforts({
  saved,
  heat = {},
  motion,
  windows,
  density = false,
  surface,
  onPaths,
  load,
  interval,
  intensity,
  start,
  end,
  events,
}: Props) {
  const v = useMemo(() => saved ?? effortChart(motion, windows), [saved, motion, windows])
  const [acceleration, setAcceleration] = useState(false)
  const sharedCamera = useRef(defaultCamera)
  const [selected, setSelected] = useState<number | null>(null)
  const { lanes, step } = useMemo(() => accelerationLanes(v), [v])
  const intensityLane = useMemo(
    () => [{ label: 'Movement intensity', values: intensity.map((b) => b.value) }],
    [intensity],
  )
  const from = acceleration ? v.first : start,
    to = acceleration ? v.last : end
  const size = acceleration ? step : 30
  const count = acceleration ? lanes[0].values.length : intensity.length
  const visible =
    selected == null
      ? v.sprints
      : v.sprints.filter((s) => Math.min(count - 1, Math.floor((s.start - from) / size)) === selected)
  return (
    <section className="ml-analysis" aria-label={'Player movement · ' + interval}>
      {density ? (
        <CourtSurface
          sharedCamera={sharedCamera}
          {...surface}
          heat={heat}
          peaks={v.peaks}
          sprints={v.sprints}
        />
      ) : !v.count ? (
        <p>No continuous observed tracking for sprint estimates.</p>
      ) : !v.sprints.length ? (
        <p>No efforts reached the sprint threshold in this selection.</p>
      ) : (
        <SprintCourt
          sharedCamera={sharedCamera}
          key={selected ?? 'all'}
          filtered={selected !== null}
          clear={() => setSelected(null)}
          sprints={v.sprints}
          visible={visible}
        />
      )}
      <dl className="ml-stats">
        {[
          ['Distance', loadDistance(load?.distance ?? null), 'km'],
          ['Peak speed', loadPeak(load?.peak ?? null), 'km/h'],
          ['Avg. speed', load?.average?.toFixed(1) ?? '—', 'km/h'],
          ['Sprints', v.count ? v.sprints.length : '—', ''],
          ['Peak acceleration', v.acceleration?.toFixed(1) ?? '—', 'm/s²'],
          ['Peak braking', v.braking?.toFixed(1) ?? '—', 'm/s²'],
        ].map(([label, value, unit]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value} <small>{unit}</small>
            </dd>
          </div>
        ))}
      </dl>
      <div role="group" aria-label="Movement measure" className="mc-mode">
        {['Intensity', 'Acceleration & braking'].map((l, i) => (
          <button
            type="button"
            className="ui-btn"
            data-size="sm"
            key={l}
            aria-pressed={acceleration === !!i}
            data-variant={acceleration === !!i ? 'primary' : 'ghost'}
            onClick={() => {
              if (acceleration !== !!i) {
                setSelected(null)
                setAcceleration(!!i)
              }
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <p>
        {acceleration
          ? 'Peak change in speed · braking shown as magnitude'
          : '30 s intervals · 5 s tracking minimum'}
      </p>
      <MovementWave
        start={from}
        end={to}
        step={size}
        lanes={acceleration ? lanes : intensityLane}
        tracked={acceleration ? undefined : intensity.map((b) => b.seconds)}
        acceleration={acceleration}
        sprints={v.count ? v.sprints : undefined}
        events={events}
        selected={selected}
        onSelect={(i) => {
          setSelected(i)
          if (i !== null && v.sprints.length && density) onPaths?.()
        }}
      />
      <div className="mv-break-legend">
        {!!v.sprints.length && (
          <span>
            <i style={{ background: '#70b0bd', borderRadius: 1, width: 3, height: 12 }} />
            Sprint start
          </span>
        )}
        {!!events.length && (
          <>
            <span>
              <i style={{ background: '#ff8a7a' }} />
              Saving a break
            </span>
            <span>
              <i style={{ background: '#c9f43b' }} />
              Trying to win a break
            </span>
            <span>○ Saved · ● Converted</span>
          </>
        )}
      </div>
    </section>
  )
}
