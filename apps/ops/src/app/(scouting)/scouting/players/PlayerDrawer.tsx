'use client'

import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import css from './player-drawer.module.css'

export function useDrawer() {
  const ref = useRef<HTMLDialogElement>(null)
  function finish(action: () => void) {
    const panel = ref.current
    if (!panel) {
      action()
      return
    }
    if (panel.dataset.closing) return
    panel.dataset.closing = 'true'
    const exit = panel.getAnimations?.().find((a) => 'animationName' in a)
    if (!exit) {
      action()
      return
    }
    const complete = () => {
      if (ref.current === panel) action()
    }
    void exit.finished.then(complete, complete)
  }
  return { ref, finish }
}

type Props = {
  panel: RefObject<HTMLDialogElement | null>
  title: string
  subtitle: string
  player?: boolean
  wide?: boolean
  close: () => void
  busy?: boolean
  children: ReactNode
}
export default function PlayerDrawer({
  panel,
  title,
  subtitle,
  player = false,
  wide = false,
  close,
  busy = false,
  children,
}: Props) {
  useEffect(() => {
    const dialog = panel.current!
    dialog.showModal()
    return () => dialog.close()
  }, [panel])
  return (
    <dialog
      className={css.drawer}
      ref={panel}
      data-wide={wide}
      data-player={player || undefined}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === panel.current && !busy) close()
      }}
    >
      <div className={css.layout}>
        <header className={css.title}>
          <span className={css.symbol} aria-hidden>
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            >
              {player ? (
                <>
                  <circle cx="10" cy="6" r="3.3" />
                  <path d="M3.5 18v-1a6.5 5 0 0 1 13 0v1" />
                </>
              ) : wide ? (
                <>
                  <path d="M2 6h4m4 0h8M2 14h9m4 0h3" />
                  <circle cx="8" cy="6" r="2" />
                  <circle cx="13" cy="14" r="2" />
                </>
              ) : (
                <path d="M2 4h16l-6.5 7v5l-3 1v-6z" />
              )}
            </svg>
          </span>
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button
            type="button"
            className="ui-btn"
            data-variant="ghost"
            aria-label="Close"
            disabled={busy}
            onClick={close}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden
            >
              <path d="m4 4 12 12M4 16 16 4" />
            </svg>
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
