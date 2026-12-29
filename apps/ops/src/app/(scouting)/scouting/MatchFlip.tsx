'use client'

import { useEffect, useRef, useState, type ReactNode, type PointerEvent, type CSSProperties } from 'react'
import { useMatchOpening, type MatchIdentity } from './MatchOpening'
import css from './matches.module.css'

export default function MatchFlip({
  match,
  children,
  stats,
  footer,
  status,
  statusLabel,
  delay,
  category,
  hasScore,
}: {
  match: MatchIdentity
  children: ReactNode
  stats: ReactNode
  footer: ReactNode
  status: ReactNode
  statusLabel: string
  delay: number
  category?: string
  hasScore: boolean
}) {
  const transition = useMatchOpening()
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressed = useRef(false)
  const front = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)
  function stop() {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => stop, [])
  useEffect(() => {
    if (moveFocus.current) (open ? back : front).current?.focus({ preventScroll: true })
    moveFocus.current = false
  }, [open])
  useEffect(() => {
    if (!open) return
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      suppressed.current = true
      moveFocus.current = !!back.current?.parentElement?.contains(document.activeElement)
      setOpen(false)
    }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [open])
  function toggle(next: boolean) {
    stop()
    suppressed.current = !next
    moveFocus.current = true
    setOpen(next)
  }
  function preview(e: PointerEvent<HTMLElement>) {
    if (open || suppressed.current || e.pointerType !== 'mouse') return
    if (
      (e.target as Element).closest('a:not(.' + css.report + '),button') ||
      e.currentTarget.contains(document.activeElement)
    ) {
      stop()
      return
    }
    if (timer.current === null)
      timer.current = setTimeout(() => {
        timer.current = null
        setOpen(true)
      }, 420)
  }
  return (
    <article
      className={css.tile}
      data-match-id={match.id}
      data-category={category}
      data-flipped={open}
      style={{ '--delay': delay + 'ms' } as CSSProperties}
      onClickCapture={(e) => {
        if (e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return
        const link = (e.target as Element).closest<HTMLAnchorElement>('a[data-open-match]')
        if (link && link.target !== '_blank') transition?.begin(match, e.currentTarget, link.pathname)
      }}
      onPointerOver={preview}
      onPointerDown={stop}
      onPointerLeave={(e) => {
        stop()
        suppressed.current = false
        if (e.pointerType === 'mouse' && !e.currentTarget.contains(document.activeElement)) setOpen(false)
      }}
      onFocus={stop}
      onBlur={(e) => {
        if (!moveFocus.current && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <div className={css.front} inert={open} aria-hidden={open}>
        {children}
        <footer>
          <button
            ref={front}
            className={'ui-btn ' + css.flipButton}
            data-size="sm"
            data-variant="ghost"
            type="button"
            onClick={() => toggle(true)}
            title={hasScore ? 'Show match stats' : 'Show match preview'}
            aria-label={hasScore ? 'Show match stats' : 'Show match preview'}
            aria-description={statusLabel}
          >
            <svg viewBox="0 0 20 20" fill="none" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 16v-5M10 16V4M16 16V8" />
            </svg>
            {status}
          </button>
          {footer}
        </footer>
      </div>
      <div className={css.back} inert={!open} aria-hidden={!open}>
        <button
          ref={back}
          className={'ui-btn ' + css.flipBack}
          data-size="sm"
          data-variant="ghost"
          type="button"
          onClick={() => toggle(false)}
          aria-label="Back to match card"
          title="Back to match card"
        >
          <svg
            viewBox="0 0 20 20"
            fill="none"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M7 3 3 7l4 4M3 7h9a5 5 0 0 1 0 10H8" />
          </svg>
        </button>
        {stats}
      </div>
    </article>
  )
}
