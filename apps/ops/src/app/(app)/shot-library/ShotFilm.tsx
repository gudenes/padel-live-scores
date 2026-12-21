'use client'
import { useEffect, useRef, useState } from 'react'
import {
  working,
  mediaUrl,
  phases,
  type Clip,
  type Entry,
} from '@/lib/shot-library'
export const clock = (s: number) =>
  Math.floor(s / 60) + ':' + (s % 60).toFixed(2).padStart(5, '0')
const edges = [
  [5, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [12, 14],
  [13, 15],
  [14, 16],
]
function Skeleton({
  points,
  ratio,
  color,
}: {
  points: Clip['poses'][number]
  ratio: number
  color: string
}) {
  // Points are normalized in a square with the original crop centered inside.
  const w = Math.min(ratio, 1) * 100,
    h = Math.min(1 / ratio, 1) * 100
  return (
    <svg
      className="sl-pose"
      aria-hidden
      viewBox={[(100 - w) / 2, (100 - h) / 2, w, h].join(' ')}
    >
      {[true, false].map((border) => (
        <g
          key={String(border)}
          stroke={border ? '#0c1826df' : color}
          strokeWidth={border ? 1.05 : 0.6}
          strokeLinecap="round"
        >
          {edges.map(([a, b]) => {
            const p = points[a],
              q = points[b]
            return p && q ? (
              <line
                key={a + '-' + b}
                x1={p[0] * 100}
                y1={p[1] * 100}
                x2={q[0] * 100}
                y2={q[1] * 100}
              />
            ) : null
          })}
        </g>
      ))}
      {points.map((p, i) =>
        p && i >= 5 ? (
          <circle
            key={i}
            cx={100 * p[0]}
            cy={100 * p[1]}
            r=".65"
            fill="white"
            stroke="#142333"
            strokeWidth=".3"
          />
        ) : null,
      )}
    </svg>
  )
}
export function ShotFilm({
  entry,
  phase,
  video = false,
  bones = true,
  second = false,
}: {
  entry: Entry
  phase: number
  video?: boolean
  bones?: boolean
  second?: boolean
}) {
  const c = entry.evidence,
    ref = useRef<HTMLVideoElement>(null)
  const [ratio, setRatio] = useState(0),
    [failed, setFailed] = useState(false)
  const t = Number.isFinite(c.times[phase]) ? c.times[phase] - c.start : 0
  const asset = video && bones && entry.bundle ? 'overlay' : 'video'
  const src = mediaUrl(c.id, asset)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    function seek() {
      if (v) {
        v.pause()
        v.currentTime = Math.max(0, t + 0.001)
        setRatio(v.videoWidth / v.videoHeight)
      }
    }
    if (v.readyState >= 1) seek()
    else v.addEventListener('loadedmetadata', seek, { once: true })
    return () => v.removeEventListener('loadedmetadata', seek)
  }, [src, t, video])
  if (!entry.playable || failed)
    return (
      <div className="sl-film">
        {failed
          ? 'Could not load this video. Refresh to retry.'
          : 'Attach an MP4 in Review clip.'}
        {bones && (
          <Skeleton
            ratio={1}
            points={c.poses[phase]}
            color={second ? '#ffbf5b' : '#6de3ff'}
          />
        )}
      </div>
    )
  return (
    <div
      className="sl-film"
      style={
        entry.bundle
          ? { backgroundImage: 'url("' + mediaUrl(c.id, 'poster') + '")' }
          : undefined
      }
    >
      <video
        ref={ref}
        src={src}
        muted
        playsInline
        controls={video}
        preload="auto"
        aria-label={c.id + ' ' + phases[phase]}
        onError={() => setFailed(true)}
      />
      {!video && bones && ratio > 0 && (
        <Skeleton
          ratio={ratio}
          points={c.poses[phase]}
          color={second ? '#ffbf5b' : '#6de3ff'}
        />
      )}
      {!video && !working(entry) && (
        <span className="sl-clock">{clock(c.times[phase])}</span>
      )}
    </div>
  )
}
