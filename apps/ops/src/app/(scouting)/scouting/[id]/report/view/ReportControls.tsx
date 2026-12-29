'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import './report-controls.css'

type SectionProps = {
  label: string
  sections: Record<string, string>
  value: string
  select: (next: string) => void
}

export function ReportSubtabs({ label, sections, value, select }: SectionProps) {
  return (
    <div role="group" className="mv-subtabs" aria-label={label}>
      {Object.entries(sections).map(([id, title]) => (
        <button
          key={id}
          type="button"
          className="ui-btn"
          data-size="sm"
          data-variant={value === id ? 'primary' : 'default'}
          aria-pressed={value === id}
          onClick={() => select(id)}
        >
          {title}
        </button>
      ))}
    </div>
  )
}

type SwitchProps = {
  label: string
  values: string[]
  value: string
  select: (next: string) => void
  sets?: boolean
}
function reducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

// Move one highlight between the actual buttons, including unequal labels.
function Switch({ label, values, value, select, sets }: SwitchProps) {
  const track = useRef<HTMLDivElement>(null)
  const optionsKey = values.join('|')
  useLayoutEffect(() => {
    const el = track.current!
    const current = el.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    if (!current) return
    function measure() {
      if (!current?.offsetWidth) return
      el.style.setProperty('--selected-x', current.offsetLeft + 'px')
      el.style.setProperty('--selected-width', current.offsetWidth + 'px')
    }
    measure()
    const left = current.offsetLeft
    const right = left + current.offsetWidth
    if (left < el.scrollLeft || right > el.scrollLeft + el.clientWidth) {
      el.scrollTo?.({
        left: left + (current.offsetWidth - el.clientWidth) / 2,
        behavior: reducedMotion() ? 'instant' : 'smooth',
      })
    }
    if (typeof ResizeObserver === 'undefined') return
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    for (const button of el.querySelectorAll('button')) resize.observe(button)
    return () => resize.disconnect()
  }, [value, optionsKey])
  return (
    <div
      ref={track}
      role="group"
      aria-label={label}
      className={sets ? 'report-switch report-sets' : 'report-switch report-sections'}
    >
      <span aria-hidden="true" className="ui-btn report-selection" data-variant="primary" data-size="sm" />
      {values.map((key) => (
        <button
          type="button"
          className="ui-btn"
          data-variant="ghost"
          data-size="sm"
          key={key}
          aria-pressed={key === value}
          onClick={() => select(key)}
        >
          {sets
            ? key === 'all'
              ? 'Full match'
              : 'Set ' + key
            : key === 'Players'
              ? 'Player performance'
              : key}
        </button>
      ))}
    </div>
  )
}
type Props = {
  tabs: string[]
  tab: string
  changeTab: (tab: string) => void
  scopes: string[]
  scope: string
  changeScope: (scope: string) => void
  caption: string
  score?: ReactNode
  action?: ReactNode
  metricContext?: ReactNode
  detail?: string
}

export default function ReportControls({
  tabs,
  tab,
  changeTab,
  scopes,
  scope,
  changeScope,
  caption,
  score,
  action,
  metricContext,
  detail,
}: Props) {
  const marker = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const index = tabs.indexOf(tab)
  const prev = useRef({ tab, scope, detail, index })
  useLayoutEffect(() => {
    const anchor = marker.current!,
      el = bar.current!
    const root = el.closest('main.main')
    if (typeof IntersectionObserver === 'undefined') return
    // Only the compact summary changes. The card, controls and content keep
    // their natural size and position throughout the scroll.
    const observer = new IntersectionObserver(
      ([entry]) => {
        el.toggleAttribute(
          'data-pinned',
          !entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0),
        )
      },
      { root },
    )
    observer.observe(anchor)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const previous = prev.current
    prev.current = { tab, scope, detail, index }
    const changedTab = previous.tab !== tab
    if (!changedTab && previous.scope === scope && previous.detail === detail) return
    const el = bar.current!
    if (changedTab || previous.detail !== detail) {
      const root = el.closest('main.main')
      const delta = marker.current!.getBoundingClientRect().top - (root?.getBoundingClientRect().top ?? 0)
      if (delta < -2) (root ?? window).scrollBy({ top: delta + 2, behavior: 'instant' })
    }
    const panel = el.parentElement?.querySelector<HTMLElement>(':scope > .tabContent')
    if (!panel?.animate || reducedMotion()) return
    const direction = index >= previous.index ? 1 : -1
    const animation = panel.animate(
      [
        { opacity: 0.45, transform: changedTab ? 'translateX(' + direction * 10 + 'px)' : 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: changedTab ? 250 : 190, easing: 'cubic-bezier(.2,.8,.2,1)' },
    )
    return () => animation.cancel()
  }, [tab, scope, detail, index])
  return (
    <>
      <div className="report-anchor" ref={marker} aria-hidden="true" />
      <div className="report-controls" ref={bar} data-video={tab === 'Video review'}>
        {scopes.length > 0 && (
          <div className="report-scope">
            <Switch
              label="Filter match report by set"
              values={scopes}
              value={scope}
              select={changeScope}
              sets
            />
            <div className="report-context">
              <span key={scope} className="report-count">
                {caption}
              </span>
              {score && (
                <button
                  type="button"
                  className="ui-btn report-score"
                  data-size="sm"
                  data-variant="ghost"
                  aria-label="Show full match score and players"
                  onClick={() => {
                    marker.current?.previousElementSibling?.scrollIntoView({
                      block: 'start',
                      behavior: reducedMotion() ? 'instant' : 'smooth',
                    })
                  }}
                >
                  {score}
                </button>
              )}
            </div>
            {action}
          </div>
        )}
        <Switch label="Match report sections" values={tabs} value={tab} select={changeTab} />
        {metricContext}
      </div>
    </>
  )
}
