'use client'

import { useEffect, useRef, useState } from 'react'
import LabsMark from '@/components/shell/LabsMark'
import type { startFlight } from './flight'
import css from './launch.module.css'

export function Launch({ name, role, close }: { name?: string; role: string; close: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof startFlight>>(undefined)
  const [joining, setJoining] = useState(false)
  const finish = useRef<number | null>(null)

  function enter() {
    if (finish.current !== null) return
    const duration = 1050
    if (!scene.current?.enter(duration)) {
      close()
      return
    }
    setJoining(true)
    // The modal must close even if the browser throttles rendering mid-flight.
    finish.current = window.setTimeout(close, duration)
  }

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !window.matchMedia || !window.CanvasRenderingContext2D) return
    let disposed = false
    // Keep the renderer out of the regular Home bundle and leave the static mark if unavailable.
    void import('./flight')
      .then(({ startFlight }) => {
        if (disposed) return
        scene.current = startFlight(canvas)
      })
      .catch(() => {})
    return () => {
      disposed = true
      if (finish.current !== null) window.clearTimeout(finish.current)
      scene.current?.stop()
      scene.current = undefined
    }
  }, [])

  return (
    <div className={joining ? css.stage + ' ' + css.joining : css.stage} aria-busy={joining}>
      <canvas aria-hidden="true" ref={ref} />
      <LabsMark className={css.fallback} />
      <header>
        <span className={css.wordmark} role="img" aria-label="Padel Labs" />
        <button
          type="button"
          className="ui-btn"
          data-variant="ghost"
          onClick={close}
          aria-label="Close welcome"
        >
          Skip intro <span aria-hidden="true">✕</span>
        </button>
      </header>
      <section>
        <h2 id="welcome-title">
          The future of
          <br /> padel data science
          <br /> <em>is here.</em>
        </h2>
        <p id="welcome-message">
          And <span>you’re building it</span>
          {name ? ', ' + name : ''}.
        </p>
        <button
          type="button"
          className="ui-btn"
          data-variant="primary"
          onClick={enter}
          aria-disabled={joining}
        >
          Let’s get started <span aria-hidden="true">→</span>
        </button>
      </section>
      <footer>
        <span>{role}</span>
      </footer>
    </div>
  )
}
