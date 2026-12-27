'use client'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useRef,
  type ReactNode,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import LabsMark from '@/components/shell/LabsMark'
import MatchPortrait from './MatchPortrait'
import css from './match-opening.module.css'

export type MatchIdentity = {
  id: string
  tournament: string
  round: string
  people: { name: string; photo?: string | null }[]
}

export function MatchLineup({ match }: { match: MatchIdentity }) {
  return (
    <div className={css.lineup}>
      {[0, 1].map((t) => {
        const players = match.people.slice(2 * t, 2 * t + 2)
        return (
          <div key={t} className={css.team}>
            <div className={css.portraits}>
              {players.map((p, i) => (
                <MatchPortrait key={i} name={p.name} photo={p.photo} />
              ))}
            </div>
            <div className={css.names}>
              {players.map((p, i) => (
                <span key={i} title={p.name}>
                  {p.name.trim().split(/\s+/).slice(1).join(' ') || p.name}
                </span>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TrackingMark({ message }: { message: string }) {
  return (
    <div className={css.tracker} aria-hidden="true">
      <div className={css.field}>
        <LabsMark className={css.mark} />
      </div>
      <div className={css.brand}>
        <span>PADEL LABS</span>
        <span>.</span>
      </div>
      <div className={css.caption} key={message}>
        {message}
      </div>
    </div>
  )
}

type Origin = {
  match: MatchIdentity
  portraits: DOMRect[]
  target: string
  source: string
  style: CSSProperties
}
type Opening = Origin & {
  motion: 'opening' | 'waiting' | 'closing'
  preparing?: boolean
  done?: boolean
}
type Transition = {
  begin: (match: MatchIdentity, tile: HTMLElement, target: string) => void
  preparing: (id: string) => void
  ready: (id: string) => void
}
const OpeningContext = createContext<Transition | null>(null)
export function useMatchOpening() {
  return useContext(OpeningContext)
}

// The front and the flipped card arrange the same people differently.
function cardPortraits(tile: HTMLElement) {
  return Array.from(tile.querySelectorAll('[aria-hidden="false"] [data-match-portrait]'), (el) =>
    el.getBoundingClientRect(),
  )
}

function PlayerArrival({ opening }: { opening: Opening }) {
  const header = useRef<HTMLDivElement>(null)
  const { match, portraits, motion, done } = opening
  useLayoutEffect(() => {
    if (!header.current || reduced()) return
    const faces = Array.from(header.current.querySelectorAll<HTMLElement>('[data-match-portrait]'))
    const entering = motion === 'opening' && !done
    const leaving = motion === 'closing'
    const report =
      !entering && !leaving
        ? Array.from(document.querySelectorAll('main.main .report-hero .heroTeam img'), (el) =>
            el.getBoundingClientRect(),
          )
        : []
    const targets = entering || leaving ? portraits : report
    const animations: Animation[] = []
    faces.forEach((face, i) => {
      const rect = face.getBoundingClientRect()
      const target = targets[i]
      if (
        !target?.width ||
        !rect.width ||
        !face.animate ||
        target.bottom < 0 ||
        target.top > window.innerHeight
      )
        return
      const x = target.left + target.width / 2 - rect.left - rect.width / 2
      const y = target.top + target.height / 2 - rect.top - rect.height / 2
      const travel = {
        transform: 'translate(' + x + 'px,' + y + 'px) scale(' + target.width / rect.width + ')',
      }
      const resting = { transform: 'translate(0,0) scale(1)' }
      const fromCard = entering || motion === 'waiting'
      animations.push(
        face.animate(fromCard ? [travel, resting] : [resting, travel], {
          duration: entering ? 510 : leaving ? 515 : 205,
          delay: entering ? i * 18 : 0,
          easing: leaving ? 'cubic-bezier(.5,0,.24,1)' : 'cubic-bezier(.22,.75,.19,1)',
          fill: 'both',
        }),
      )
    })
    return () => animations.forEach((animation) => animation.cancel())
  }, [portraits, motion, done])
  return (
    <div ref={header} className={css.arrival} aria-hidden="true">
      {[0, 1].map((t) => (
        <div className={css.pair} key={t}>
          {match.people.slice(t * 2, t * 2 + 2).map((player, i) => (
            <div key={i}>
              <MatchPortrait name={player.name} photo={player.photo} />
              <span className={css.label}>{player.name}</span>
            </div>
          ))}
        </div>
      ))}
      <div className={css.event}>
        <span>{match.tournament}</span>
        <small>{match.round}</small>
        <b>VS</b>
      </div>
    </div>
  )
}

function geometry(bounds: DOMRect, rect: DOMRect) {
  const x = rect.left - bounds.left,
    y = rect.top - bounds.top
  return {
    left: bounds.left,
    top: bounds.top,
    right: 0,
    bottom: 0,
    '--crop': [y, bounds.width - x - rect.width, bounds.height - y - rect.height, x]
      .map((n) => n + 'px')
      .join(' '),
    '--dx': x + rect.width / 2 - bounds.width / 2 + 'px',
    '--dy': y + rect.height / 2 + 'px',
    '--shrink': Math.min(0.78, rect.width / 430),
  } as CSSProperties
}
function reduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function MatchOpening({ children }: { children: ReactNode }) {
  const path = usePathname()
  const origin = useRef<Origin | null>(null)
  const previousPath = useRef(path)
  const [opening, setOpening] = useState<Opening | null>(null)
  const transition = useMemo<Transition>(
    () => ({
      begin(match, tile, target) {
        if (reduced()) return
        const bounds = tile.closest('main.main')?.getBoundingClientRect()
        if (!bounds?.width || !bounds.height) return
        const entry = {
          match,
          portraits: cardPortraits(tile),
          target,
          source: location.pathname + location.search,
          style: geometry(bounds, tile.getBoundingClientRect()),
        }
        origin.current = entry
        setOpening({ ...entry, motion: 'opening' })
      },
      preparing(id) {
        setOpening((o) =>
          o?.motion === 'opening' && o.match.id === id && !o.preparing ? { ...o, preparing: true } : o,
        )
      },
      ready(id) {
        setOpening((o) =>
          o?.motion === 'opening' && o.match.id === id && !o.done ? { ...o, done: true } : o,
        )
      },
    }),
    [],
  )
  // Use the existing scouting navigation for URL, focus and scroll restoration.
  // The animation itself only lives for the grid-to-report visit.
  useLayoutEffect(() => {
    const from = previousPath.current
    previousPath.current = path
    const entry = origin.current
    // History navigation can restore a cached page before the popstate listener.
    if (
      entry &&
      from === entry.target &&
      path === '/scouting' &&
      location.pathname + location.search === entry.source &&
      !reduced()
    ) {
      setOpening((current) => (current?.motion === 'waiting' ? current : { ...entry, motion: 'waiting' }))
    }
  }, [path])
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const entry = origin.current
      if (
        !entry ||
        path !== entry.target ||
        e.button !== 0 ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.defaultPrevented
      )
        return
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null
      if (
        link &&
        link.origin === location.origin &&
        link.pathname + link.search === entry.source &&
        link.target !== '_blank' &&
        !reduced()
      ) {
        setOpening({ ...entry, motion: 'waiting' })
      }
    }
    function pop() {
      const entry = origin.current
      if (
        entry &&
        path === entry.target &&
        location.pathname + location.search === entry.source &&
        !reduced()
      )
        setOpening({ ...entry, motion: 'waiting' })
      else setOpening(null)
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', pop, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('popstate', pop, true)
    }
  }, [path])
  useEffect(() => {
    if (!opening) return
    const clear = () => setOpening(null)
    if (path !== '/scouting' && path !== opening.target) {
      clear()
      return
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear()
    }
    const timeout = window.setTimeout(clear, opening.done ? 260 : opening.motion === 'closing' ? 570 : 10000)
    window.addEventListener('keydown', escape)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('keydown', escape)
    }
  }, [opening, path])
  useEffect(() => {
    if (opening?.motion !== 'waiting' || path !== '/scouting') return
    let start: number | undefined
    let frame = 0,
      previous: DOMRect | undefined
    const locate = () => {
      const grid = document.querySelector<HTMLElement>('[data-match-grid]')
      const tile = Array.from(grid?.querySelectorAll<HTMLElement>('[data-match-id]') ?? []).find(
        (el) => el.dataset.matchId === opening.match.id,
      )
      const bounds = tile?.closest('main.main')?.getBoundingClientRect()
      const rect = tile?.getBoundingClientRect()
      if (grid && start === undefined) start = performance.now()
      if ((grid && !tile) || (start !== undefined && performance.now() - start > 1500)) {
        setOpening(null)
        return
      }
      // Wait until the restored grid settles. Never shrink toward a stale/off-screen card.
      if (
        tile &&
        rect &&
        bounds &&
        rect.width &&
        rect.bottom > bounds.top &&
        rect.top < bounds.bottom &&
        previous &&
        Math.abs(previous.top - rect.top) < 0.5 &&
        Math.abs(previous.left - rect.left) < 0.5
      ) {
        setOpening({
          ...opening,
          motion: 'closing',
          portraits: cardPortraits(tile),
          style: geometry(bounds, rect),
        })
        tile.animate?.(
          [
            { boxShadow: '0 0 0 3px var(--lime)', borderRadius: '15px' },
            { boxShadow: '0 0 0 0 transparent', borderRadius: '15px' },
          ],
          { delay: 420, duration: 650, easing: 'ease-out' },
        )
        return
      }
      previous = rect
      frame = requestAnimationFrame(locate)
    }
    frame = requestAnimationFrame(locate)
    return () => cancelAnimationFrame(frame)
  }, [opening, path])
  const returning = opening?.motion !== 'opening'
  const message = returning
    ? 'Back to matches'
    : opening?.done
      ? 'Match ready'
      : opening?.preparing
        ? 'Preparing match insights…'
        : path === opening?.target
          ? 'Loading match data…'
          : 'Opening match…'
  return (
    <OpeningContext.Provider value={transition}>
      {children}
      {opening && <MatchStage opening={opening} message={message} />}
    </OpeningContext.Provider>
  )
}

function MatchStage({ opening, message }: { opening: Opening; message: string }) {
  return createPortal(
    <div
      role="status"
      aria-label={message}
      className={css.stage}
      data-motion={opening.motion}
      data-match-opening=""
      data-ready={!!opening.done}
      style={opening.style}
    >
      <PlayerArrival opening={opening} />
      <TrackingMark message={message} />
    </div>,
    document.body,
  )
}
