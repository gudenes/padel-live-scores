'use client'
import { useFeatureView } from '@/components/analytics/AdminAnalytics'
import { useLayoutEffect, useEffect, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import type { Analysis } from '@/lib/scouting/intelligence/profile-analysis'
const TacticalAnalysis = dynamic(() => import('./TacticalAnalysis'))
const CourtMovement = dynamic(() => import('./CourtMovement'))
const ShotPatterns = dynamic(() => import('./ShotPatterns'))
import TrackingMetrics from '../TrackingMetrics'
import type { Match } from '@/lib/scouting/intelligence/model'
import { poolGuide } from '@/lib/scouting/intelligence/guide-facts'
import css from './analysis.module.css'

const tabs = [
  ['overview', 'Overview', 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
  ['serve-direction', 'Tactical analysis', 'M3 17q8-19 17-9m-5 1 5-1-1-5M21 13q-6 10-16 6m5-2-5 2 2 4'],
  ['court-movement', 'Movement', 'M2 14l10 5 10-5M2 18l10 5 10-5M2 10l10-8 10 8-10 5z'],
  ['shot-selection', 'Shot patterns', 'M3 21h18M5 17v-6h3v6zM11 17V4h3v13zM17 17V8h3v9z'],
]
function currentTab() {
  const hash = location.hash.slice(1)
  if (
    hash === 'return-direction' ||
    hash === 'opponent-returns' ||
    hash === 'smash-conversion' ||
    hash === 'smash-replays' ||
    hash === 'smash-zones'
  )
    return 1
  return Math.max(
    0,
    tabs.findIndex(([id]) => id === hash),
  )
}
type Payload = Analysis & { source: string; partial: boolean }
export default function ProfileTabs({
  player,
  competition = '',
  matches,
  year,
  archive,
  children,
}: {
  player: string
  competition?: string
  matches?: Match[]
  year: string
  archive: ReactNode
  children: ReactNode
}) {
  const [data, setData] = useState<Payload | null>(null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [{ view, leaving }, setPage] = useState({ view: 0, leaving: -1 })
  useFeatureView('profile', player ? tabs[view][0] : null)
  const active = view > 0
  useEffect(() => {
    if (!player || !active || data || failed) return
    const controller = new AbortController()
    const q = new URLSearchParams({ player, year, analysis: '1' })
    new URLSearchParams(competition).forEach((v,k)=>q.set(k,v))
    fetch('/api/internal/scouting-intelligence?' + q, { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error('Analysis unavailable')
        const result = await r.json()
        if (!controller.signal.aborted) setData(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [player, year, competition, active, data, retry, failed])
  const bar = useRef<HTMLDivElement>(null)
  const stack = useRef<HTMLDivElement>(null)
  const indicator = useRef<HTMLSpanElement>(null)
  function switchPage(index: number) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    setPage((prev) => (prev.view === index ? prev : { view: index, leaving: reduced ? -1 : prev.view }))
  }
  useEffect(() => {
    if (!player) return
    function read() {
      switchPage(currentTab())
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [player])
  useLayoutEffect(() => {
    const rail = bar.current,
      line = indicator.current
    if (!rail || !line) return
    function position() {
      const tab = rail?.querySelector<HTMLButtonElement>('[aria-selected=true]')
      if (!tab || !line) return
      line.style.width = tab.offsetWidth + 'px'
      line.style.transform = 'translateX(' + tab.offsetLeft + 'px)'
    }
    position()
    const obs = new ResizeObserver(position)
    obs.observe(rail)
    rail.querySelectorAll('button').forEach((button) => obs.observe(button))
    return () => obs.disconnect()
  }, [view])
  useLayoutEffect(() => {
    const frame = stack.current
    if (!frame || leaving < 0) return
    const front = frame.children[view],
      back = frame.children[leaving]
    const direction = view > leaving ? 1 : -1
    const shift = Math.min(frame.clientWidth * 0.115, 108) * direction
    const finish = () =>
      setPage((p) => (p.view === view && p.leaving === leaving ? { view, leaving: -1 } : p))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    const outgoing = back.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateX(' + -shift * 0.65 + 'px) scale(.972)' },
      ],
      { duration: 280, easing: 'cubic-bezier(.36,0,.4,1)', fill: 'forwards' },
    )
    const incoming = front.animate(
      [
        { opacity: 0, transform: 'translateX(' + shift + 'px) scale(.975)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 520, delay: 80, easing: 'cubic-bezier(.19,.85,.23,1)', fill: 'backwards' },
    )
    incoming.onfinish = finish
    return () => {
      incoming.onfinish = null
      incoming.cancel()
      outgoing.cancel()
    }
  }, [view, leaving])
  useEffect(() => {
    const rail = bar.current
    if (!rail || view === 0) return
    const id = requestAnimationFrame(() => {
      const top = rail.getBoundingClientRect().top
      if (top < 72 || top > Math.max(145, innerHeight - 675)) {
        rail.scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
      }
    })
    return () => cancelAnimationFrame(id)
  }, [view])
  function choose(i: number) {
    if (i === view) return
    window.history.pushState(null, '', '#' + tabs[i][0])
    switchPage(i)
  }
  if (!player) return <>{children}</>
  function panel(i: number) {
    if (i === 0) return children
    if (i !== view && i !== leaving) return null
    if (!data)
      return (
        <div className={css.movement} role="status">
          {failed ? (
            <>
              <p>Player analysis could not load.</p>
              <button
                type="button"
                className="ui-btn"
                data-variant="ghost"
                onClick={() => {
                  setFailed(false)
                  setRetry((v) => v + 1)
                }}
              >
                Try again
              </button>
            </>
          ) : (
            'Loading player analysis…'
          )}
        </div>
      )
    const empty = (text: string) => <div className={css.movement}>{text}</div>
    return (
      <>
        {data.partialMatches > 0 && (
          <p className={css.coverage}>Match details · {data.partialMatches} with partial scouting coverage</p>
        )}
        {data.partial && <p role="status">Some tracking data is unavailable. Coverage may be incomplete.</p>}
        {i === 1 ? (
          data.matches ? (
            <TacticalAnalysis data={data} year={year} />
          ) : (
            empty('No scored rallies from completed match details in this period.')
          )
        ) : i === 2 ? (
          data.movement.matches ? (
            <CourtMovement raw={data.movement} />
          ) : (
            empty('No published movement tracking for this player in this period.')
          )
        ) : data.patterns.length ? (
          <ShotPatterns rows={data.patterns} archive={archive} />
        ) : (
          archive || empty('No tagged shots for this period.')
        )}
      </>
    )
  }
  return (
    <>
      <div className={css.tabs} ref={bar} role="tablist" aria-label="Player profile">
        {tabs.map(([id, label, d], i) => (
          <button
            key={id}
            role="tab"
            id={'tab-' + id}
            type="button"
            aria-selected={view === i}
            aria-controls={'pane-' + id}
            tabIndex={view === i ? 0 : -1}
            onClick={() => choose(i)}
            onKeyDown={(e) => {
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? tabs.length - 1
                    : e.key === 'ArrowRight'
                      ? (i + 1) % tabs.length
                      : e.key === 'ArrowLeft'
                        ? (i + tabs.length - 1) % tabs.length
                        : -1
              if (next < 0) return
              e.preventDefault()
              choose(next)
              bar.current?.querySelectorAll('button')[next]?.focus()
            }}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d={d} />
            </svg>
            {label}
          </button>
        ))}
        <span className={css.indicator} ref={indicator} aria-hidden="true" />
      </div>
      <div className={css.stack} ref={stack} data-moving={leaving !== -1}>
        {tabs.map(([id], i) => (
          <div
            id={'pane-' + id}
            role="tabpanel"
            key={id}
            aria-labelledby={'tab-' + id}
            hidden={i !== view && i !== leaving}
            inert={i !== view}
            aria-hidden={i !== view}
            data-leaving={i === leaving}
            className={css.pane}
          >
            {i === 2 && view === i && matches?.some(m => m.guideTracking) && (
              <TrackingMetrics facts={[poolGuide(matches, player)]} totalMatches={matches.length} />
            )}
            {panel(i)}
          </div>
        ))}
      </div>
    </>
  )
}
