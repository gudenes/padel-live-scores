'use client'
import { useEffect, useLayoutEffect, useRef, useId, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { guide, guideDetails, tracking, type GuideKey } from '@/lib/scouting/intelligence/guide-metrics'
import type { PlayerSummary } from '@/lib/scouting/intelligence/player-metrics'
import type { Row } from './Intelligence'
import { TrackingFlag } from './TrackingFlag'
import tip from './metric-headers.module.css'

export function GuideContent({
  column,
  row,
  header = false,
}: {
  column: GuideKey
  row?: Row
  header?: boolean
}) {
  const item = guide[column]
  const { calc, breakdown, scope, empty, result, coverage } = guideDetails(
    column,
    (row?.summary as PlayerSummary | undefined)?.guide,
  )
  return (
    <>
      <div className={tip.overline}>
        <strong>{item.label}</strong>
        <span className={tip.goal}>
          {column} ·{' '}
          {tracking(column)
            ? 'Tracking'
            : item.scope === 'clock'
              ? 'Timing pilot'
              : column === 'M21'
                ? 'Unavailable'
                : 'Match detail'}
        </span>
      </div>
      <p>{item.help}</p>
      {coverage && <TrackingFlag coverage={coverage} dark />}
      <div className={tip.rule}>{item.rule}</div>
      {row && (
        <>
          <div className={tip.example}>
            <span>
              {header ? 'Example · ' : ''}
              {row.people[0].name}
            </span>
            <div>
              {calc && <span>{calc} = </span>}
              <b>{result}</b>
            </div>
          </div>
          {breakdown.length > 0 && (
            <div className={tip.lines}>
              {breakdown.map(([title, v]) => (
                <div key={title}>
                  <span>{title}</span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
          )}
          {(!coverage || (result !== '—' && item.scope !== 'paths')) && (
            <p className={tip.scope}>{result === '—' ? empty : scope}</p>
          )}
        </>
      )}
      {!row && !coverage && <p>{empty}</p>}
    </>
  )
}
export function GuideCell({ row, column, text }: { row: Row; column: GuideKey; text: string }) {
  return <MetricTooltip detail={<GuideContent column={column} row={row} />}>{text}</MetricTooltip>
}

export function MetricTooltip({
  children,
  detail,
  className = tip.value,
}: {
  children: ReactNode
  detail: ReactNode
  className?: string
}) {
  const [show, set] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null),
    panel = useRef<HTMLDivElement>(null),
    id = useId()
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  function close() {
    if (timeout.current) clearTimeout(timeout.current)
    set(false)
  }
  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current)
    },
    [],
  )
  useLayoutEffect(() => {
    if (!show || !anchor.current || !panel.current) return
    const r = anchor.current.getBoundingClientRect(),
      el = panel.current
    const center = (r.left + r.right) / 2
    const x = Math.max(8, Math.min(center - el.offsetWidth / 2, innerWidth - el.offsetWidth - 8))
    const above = r.top >= el.offsetHeight + 12
    const y = above ? r.top - el.offsetHeight - 6 : r.bottom + 6
    el.style.top = Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8)) + 'px'
    el.style.left = x + 'px'
    el.style.setProperty('--pointer', center - x + 'px')
    el.dataset.side = above ? 'above' : 'below'
    const hide = () => set(false)
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide()
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [show, detail])
  return (
    <span
      ref={anchor}
      className={className}
      tabIndex={0}
      aria-describedby={show ? id : undefined}
      onFocus={() => set(true)}
      onBlur={close}
      onMouseEnter={() => {
        timeout.current = setTimeout(() => {
          if (!document.querySelector('[data-metric-pinned]')) set(true)
        }, 240)
      }}
      onMouseLeave={close}
    >
      {children}
      {show &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="tooltip"
            className={tip.card + ' ' + tip.detail + ' ' + tip.cellCard}
          >
            {detail}
          </div>,
          document.body,
        )}
    </span>
  )
}
