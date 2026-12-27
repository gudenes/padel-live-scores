'use client'
import { useEffect, useRef, useState } from 'react'
import { profileZones } from './profile-zones.mjs'
import { percent, type Zone } from './smashStats'
import css from './shotmap.module.css'

export type Dot = { x: number; depth: number; zone: number; color: string; title: string }
type Camera = { yaw: number; pitch: number }
const home = { yaw: -0.29, pitch: 0.86 }
const limit = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const grid = Array.from({ length: 11 }, (_, i) => i)
type Pt = [number, number]

// Project the measured half-court in metres, with its net at depth zero.
function projection({ yaw, pitch }: Camera) {
  const co = Math.cos(yaw),
    si = Math.sin(yaw),
    sin = Math.sin(pitch),
    cos = Math.cos(pitch)
  const project = (x: number, y: number, h = 0): Pt => {
    const d = (y - 5) * co - (x - 5) * si
    const f = 1 / (1 - (d * cos + h * sin) / 35)
    return [((x - 5) * co + (y - 5) * si) * f, (d * sin - h * cos) * f]
  }
  const corners = [0, 10].flatMap((x) =>
    [0, 10].flatMap((y) => [project(x, y, -0.4), project(x, y, y ? 2.8 : 1)]),
  )
  const xs = corners.map((v) => v[0]),
    ys = corners.map((v) => v[1])
  const l = Math.min(...xs),
    r = Math.max(...xs),
    t = Math.min(...ys),
    b = Math.max(...ys)
  const scale = Math.min(414 / (r - l), 364 / (b - t))
  return (x: number, y: number, z = 0): Pt => {
    const [u, v] = project(x, y, z)
    return [310 + scale * (u - (l + r) / 2), 221 + scale * (v - (t + b) / 2)]
  }
}

// Screen-space offsets only. A compact spiral keeps adjacent attempts
// selectable while a stem preserves each measured anchor on the floor.
function separate(anchors: Pt[], radius: number) {
  const gap = 2 * radius + 1.6
  const bins = new Map<number, Pt[]>()
  function bin(x: number, y: number) {
    return Math.floor(x / gap) + 1024 * Math.floor(y / gap)
  }
  function free(x: number, y: number) {
    const id = bin(x, y)
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const group = bins.get(id + b * 1024 + a)
        if (group?.some(([u, v]) => (x - u) ** 2 + (y - v) ** 2 < gap * gap)) return false
      }
    return true
  }
  return anchors.map(([x, y]): Pt => {
    let placed: Pt = [x, y]
    if (!free(x, y)) {
      for (let j = 1; j <= 75; j++) {
        const d = gap * 0.41 * Math.sqrt(j),
          u = x + d * Math.cos(2.4 * j),
          v = y + d * Math.sin(2.4 * j)
        if (u > 12 && u < 608 && v > 12 && v < 430 && free(u, v)) {
          placed = [u, v]
          break
        }
      }
    }
    const k = bin(...placed)
    if (!bins.has(k)) bins.set(k, [])
    bins.get(k)!.push(placed)
    return placed
  })
}

type CourtProps = {
  dots: Dot[]
  index: number
  pick: (n: number) => void
  playing: boolean
  guides: Zone[]
  highlight: number | null
  changeZone: (zone: number) => void
  toggle: (() => void) | null
}
export default function SmashCourt({
  dots,
  index,
  pick,
  playing,
  guides,
  highlight,
  changeZone,
  toggle,
}: CourtProps) {
  const [cam, setCam] = useState<Camera>({ yaw: 0, pitch: Math.PI / 2 })
  const [hover, setHover] = useState(-1)
  const anim = useRef(0)
  const drag = useRef<null | { x: number; y: number; cam: Camera; moving: boolean; idx: number }>(null)
  function animate(from: Camera, target: Camera) {
    cancelAnimationFrame(anim.current)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCam(target)
      return
    }
    const start = performance.now()
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / 650),
        f = t * t * (3 - 2 * t)
      setCam({
        yaw: from.yaw + (target.yaw - from.yaw) * f,
        pitch: from.pitch + (target.pitch - from.pitch) * f,
      })
      if (t < 1) anim.current = requestAnimationFrame(frame)
    }
    anim.current = requestAnimationFrame(frame)
  }
  function turn(target: Camera) {
    animate(cam, target)
  }
  useEffect(() => {
    animate({ yaw: 0, pitch: Math.PI / 2 }, home)
    return () => cancelAnimationFrame(anim.current)
  }, [])
  const p = projection(cam)
  const shape = (...v: Pt[]) => v.map((a) => a.join(',')).join(' ')
  const base = (h: number) => shape(p(0, 0, h), p(10, 0, h), p(10, 10, h), p(0, 10, h))
  const line = (u: Pt, v: Pt, key: string) => <line key={key} x1={u[0]} y1={u[1]} x2={v[0]} y2={v[1]} />
  const flat = cam.pitch > 1.54
  const radius = dots.length > 150 ? 3.7 : dots.length > 85 ? 5 : 6.7
  const anchors = dots.map((d) => p(d.x, d.depth, 0.08))
  const positions = separate(anchors, radius)
  const hot = hover >= 0 && dots[hover] ? hover : index
  const anchor = positions[hot]
  const order = dots.map((_, i) => i).filter((i) => !playing || i <= index)
  if (order.includes(index)) order.push(...order.splice(order.indexOf(index), 1))
  const [netX, netY] = p(5, 0, 0.98)
  function corners(i: number) {
    const l = ((i % 3) * 10) / 3,
      r = l + 10 / 3
    const { near, far } = profileZones[Math.floor(i / 3)]
    const pad = 0.06
    return [
      p(l + pad, near + pad, 0.04),
      p(r - pad, near + pad, 0.04),
      p(r - pad, far - pad, 0.04),
      p(l + pad, far - pad, 0.04),
    ]
  }
  const overlays = guides.map((z, j) => {
    const x = j ? 499 : 9,
      y = j ? 318 : 62
    const link: Pt = [j ? x : x + 112, y + 30]
    const distance = ([u, v]: Pt) => Math.hypot(u - link[0], v - link[1])
    const ring = corners(z.i)
    const target = ring.reduce((a, b) => (distance(a) < distance(b) ? a : b))
    return { z, ring, target, link, x, y, tag: j ? 'Lowest' : 'Highest', color: j ? '#ffad7c' : '#d0fb74' }
  })
  return (
    <div className={css.scene}>
      <svg
        viewBox="0 0 620 442"
        aria-label="Smash positions facing the net. Drag to rotate or use the arrow keys."
        tabIndex={0}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return
          e.preventDefault()
          if (e.key === 'Home') turn(home)
          else
            turn({
              yaw: cam.yaw + (e.key === 'ArrowRight' ? 0.2 : e.key === 'ArrowLeft' ? -0.2 : 0),
              pitch: limit(
                cam.pitch + (e.key === 'ArrowUp' ? 0.16 : e.key === 'ArrowDown' ? -0.16 : 0),
                0.38,
                1.56,
              ),
            })
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          cancelAnimationFrame(anim.current)
          const id = (e.target as SVGElement).closest('[data-index]')?.getAttribute('data-index')
          drag.current = { x: e.clientX, y: e.clientY, cam, moving: false, idx: id ? Number(id) : -1 }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y
          if (!d.moving && Math.hypot(dx, dy) < 4) return
          d.moving = true
          setHover(-1)
          setCam({ yaw: d.cam.yaw + dx * 0.009, pitch: limit(d.cam.pitch + dy * 0.006, 0.38, Math.PI / 2) })
        }}
        onPointerUp={() => {
          const d = drag.current
          if (d && !d.moving && d.idx >= 0) pick(d.idx)
          drag.current = null
          setHover(-1)
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onPointerLeave={() => setHover(-1)}
      >
        <defs>
          <linearGradient id="smash-turf" x2="0.5" y2="1">
            <stop stopColor="#2c8178" />
            <stop offset="1" stopColor="#114c48" />
          </linearGradient>
          <pattern id="smash-mesh" width="4" height="4" patternUnits="userSpaceOnUse">
            <path d="M4 0H0V4" stroke="#9dbfc5" strokeWidth=".65" fill="none" />
          </pattern>
        </defs>
        <polygon points={base(-0.31)} fill="#103b39" stroke="#68939f" strokeWidth=".6" />
        <polygon points={base(0)} fill="url(#smash-turf)" stroke="#749c98" strokeWidth="1.7" />
        <g stroke="#c3e2ed" strokeOpacity=".15">
          {grid.map((i) => line(p(i, 0), p(i, 10), 'x' + i))}
          {grid.map((i) => line(p(0, i), p(10, i), 'y' + i))}
        </g>
        <g stroke="#e1fcff" strokeOpacity=".8" strokeWidth="1.6">
          {line(p(0, 6.95), p(10, 6.95), 'service')}
          {line(p(5, 0), p(5, 7.15), 'center')}
        </g>
        {!flat && (
          <g stroke="#5e9792" strokeWidth="1" strokeOpacity=".58" fill="#b5e8e4" fillOpacity=".08">
            {grid.slice(0, 5).map((i) => (
              <polygon
                key={i}
                points={shape(p(i * 2, 10), p(i * 2 + 2, 10), p(i * 2 + 2, 10, 2.8), p(i * 2, 10, 2.8))}
              />
            ))}
            {[0, 10].map((i) => (
              <polygon
                key={i}
                points={shape(p(i, 10), p(i, 6), p(i, 6, 1.9), p(i, 8, 1.9), p(i, 8, 2.8), p(i, 10, 2.8))}
              />
            ))}
            <polygon
              points={shape(p(0, 0), p(10, 0), p(10, 0, 0.92), p(0, 0, 0.92))}
              fill="url(#smash-mesh)"
              fillOpacity=".95"
            />
          </g>
        )}
        <g stroke="#e6fcff" strokeWidth="3.2">
          {line(p(0, 0, 0.92), p(10, 0, 0.92), 'net')}
        </g>
        <text x={netX} y={netY - 10} textAnchor="middle" fill="#49736e" fontSize="12" letterSpacing="2">
          NET
        </text>
        <g pointerEvents="none" fill="none" strokeLinejoin="round">
          {overlays.map(({ z, ring, color }) => (
            <g key={z.i}>
              <polygon points={shape(...ring)} stroke="#0a2e2b" strokeWidth="5" />
              <polygon
                points={shape(...ring)}
                stroke={color}
                strokeWidth="3"
                strokeDasharray={z === guides[1] ? '8 4' : undefined}
              />
            </g>
          ))}
          {highlight !== null && (
            <polygon
              points={shape(...corners(highlight))}
              stroke="white"
              strokeWidth="2.5"
              strokeDasharray="4 4"
            />
          )}
        </g>
        <g pointerEvents="none" stroke="#e7faff" strokeWidth="1.1" opacity=".8">
          {order.map(
            (i) =>
              Math.hypot(positions[i][0] - anchors[i][0], positions[i][1] - anchors[i][1]) > radius && (
                <g key={i}>
                  {line(anchors[i], positions[i], 'link')}
                  <circle cx={anchors[i][0]} cy={anchors[i][1]} r="1" fill="white" />
                </g>
              ),
          )}
        </g>
        {order.map((i) => {
          const d = dots[i],
            r = i === index ? radius + 2 : radius
          return (
            <g
              key={i}
              transform={'translate(' + positions[i].join(' ') + ')'}
              data-index={i}
              role="button"
              opacity={highlight !== null && d.zone !== highlight ? 0.21 : 1}
              aria-label={d.title}
              aria-pressed={i === index}
              tabIndex={i === index ? 0 : -1}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  pick(i)
                }
              }}
              onPointerEnter={() => {
                if (!drag.current) setHover(i)
              }}
              onPointerLeave={() => {
                if (!drag.current) setHover(-1)
              }}
            >
              <circle r={r + 1.6} fill="transparent" />
              <circle r={r} fill={d.color} stroke="#062e2a" strokeWidth="1.25" />
              {i === index && <circle r={r + 3} fill="none" stroke="#fff" strokeWidth="2" />}
            </g>
          )
        })}
        {overlays.map(({ z, link, target, color }) => (
          <g key={z.i} pointerEvents="none" strokeLinecap="round" fill="none">
            <polyline points={shape(link, target)} stroke="#183830" strokeWidth="3.6" />
            <polyline points={shape(link, target)} stroke={color} strokeWidth="1.8" />
            <circle cx={target[0]} cy={target[1]} r="4" fill={color} stroke="#14332d" />
          </g>
        ))}
        {overlays.map(({ z, tag, color, x, y }) => (
          <g
            key={z.i}
            className={css.callout}
            role="button"
            tabIndex={0}
            aria-label={tag + ' conversion, ' + z.name + ', ' + percent(z.made, z.n)}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => changeZone(z.i)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                changeZone(z.i)
              }
            }}
          >
            <rect x={x} y={y} width="112" height="65" rx="9" fill="#143832" />
            <g textAnchor="middle">
              <text x={x + 56} y={y + 16} fontSize="11.5" fontWeight="600" letterSpacing="1.2" fill={color}>
                {tag.toUpperCase()}
              </text>
              <text x={x + 56} y={y + 39} fontSize="22" fontWeight="650" fill="white">
                {percent(z.made, z.n)}
              </text>
              <text x={x + 56} y={y + 55} fontSize="12" fill="#d2e6e1">
                {z.made} / {z.n}
              </text>
            </g>
          </g>
        ))}
        {anchor && (
          <g pointerEvents="none">
            <circle
              cx={anchor[0]}
              cy={anchor[1]}
              r={radius + 5}
              stroke="white"
              fill="none"
              strokeWidth="1.6"
            />
            {hover >= 0 && (
              <g
                transform={
                  'translate(' +
                  limit(anchor[0], 134, 486) +
                  ' ' +
                  (anchor[1] > 66 ? anchor[1] - 47 : anchor[1] + 20) +
                  ')'
                }
              >
                <rect x="-131" width="262" height="26" rx="7" fill="#04151f" stroke="#456475" />
                <text textAnchor="middle" y="17" fontSize="13" fill={dots[hot].color}>
                  {dots[hot].title}
                </text>
              </g>
            )}
          </g>
        )}
      </svg>
      {toggle && (
        <button type="button" className={css.guides} aria-pressed={guides.length > 0} onClick={toggle}>
          Zone guides
        </button>
      )}
      <div className={css.views}>
        <button type="button" aria-pressed={!flat} onClick={() => turn(home)}>
          3D
        </button>
        <button type="button" aria-pressed={flat} onClick={() => turn({ yaw: 0, pitch: Math.PI / 2 })}>
          2D
        </button>
      </div>
      <span className={css.drag}>Drag to rotate</span>
    </div>
  )
}
