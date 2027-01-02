'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/IconSprite'
import { Launch } from './Launch'
import launch from './launch.module.css'
import { homeRelease } from './welcome-release'
import css from './home.module.css'

type Props = { account: string; name?: string; role: 'Administrator' | 'Scouter' }

async function firstVisit(account: string) {
  if (process.env.NODE_ENV !== 'production') return true
  const result = await fetch('/api/internal/home-welcome', {
    method: 'POST',
    headers: { 'x-home-account': account, 'x-home-release': homeRelease },
  })
  return result.ok ? (await result.json()).show === true : null
}

export function HomeWelcome({ account, role, name }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<'flight' | 'classic' | null>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog?.showModal) return
    const key = 'pl_welcome:' + homeRelease + ':' + account
    const variant =
      process.env.NODE_ENV === 'development' ? new URLSearchParams(location.search).get('preview') : null
    const preview = variant === 'welcome' || variant === 'welcome-classic'
    let disposed = false
    async function check() {
      if (document.visibilityState === 'hidden' || disposed || !dialog) return
      document.removeEventListener('visibilitychange', check)
      try {
        if (!preview && localStorage.getItem(key) === '1') return
      } catch {
        /* The server can still handle an account with storage blocked. */
      }
      const show = await firstVisit(account).catch(() => null)
      if (disposed || show === null || !dialog.isConnected) return
      if (show) setMode(variant === 'welcome-classic' ? 'classic' : 'flight')
      try {
        if (!preview) localStorage.setItem(key, '1')
      } catch {
        /* Browser storage is only a shortcut. */
      }
    }
    // Only claim the announcement after the visible page mounts, never on prefetch.
    const frame = requestAnimationFrame(() => {
      if (document.visibilityState === 'hidden') document.addEventListener('visibilitychange', check)
      else void check()
    })
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', check)
    }
  }, [account])

  useEffect(() => {
    if (mode && !ref.current?.open) ref.current?.showModal()
  }, [mode])

  return (
    <dialog
      className={mode === 'classic' ? css.popup + ' ' + css.welcome : launch.launch}
      onClose={(event) => {
        // Keep the final frame visible through the native dialog fade.
        const exit = event.currentTarget.getAnimations?.() ?? []
        if (!exit.length) setMode(null)
        else void Promise.allSettled(exit.map((animation) => animation.finished)).then(() => setMode(null))
      }}
      ref={ref}
      aria-labelledby="welcome-title"
      aria-describedby="welcome-message"
      data-home-welcome=""
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
    >
      {mode === 'flight' ? (
        <Launch name={name} role={role} close={() => ref.current?.close()} />
      ) : mode === 'classic' ? (
        <div>
          <header className={css.welcomeArt}>
            <svg viewBox="0 0 460 116" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
              <g transform="translate(296 61) rotate(-23) skewX(22)" stroke="#82b6a7" strokeWidth="1.5">
                <rect x="-148" y="-58" width="296" height="116" rx="3" fill="#c6ecdc" />
                <path d="M-104 -58V58 M104 -58V58 M-108 0H108" />
                <path d="M0 -64V64" stroke="#28695b" strokeWidth="3" />
                <g stroke="white" strokeWidth="2">
                  <circle cx="-71" cy="-35" r="7" fill="#f87969" />
                  <circle cx="-37" cy="27" r="7" fill="#f87969" />
                  <circle cx="91" cy="-28" r="7" fill="#46897a" />
                  <circle cx="63" cy="30" r="7" fill="#46897a" />
                </g>
              </g>
              <path
                className={css.welcomeTrail}
                d="M89 133Q194 -18 330 65"
                stroke="#34836b"
                strokeWidth="2"
                strokeLinecap="round"
                pathLength="1"
              />
              <g className={css.welcomeBall}>
                <circle cx="330" cy="65" r="16" fill="#edffb2" fillOpacity=".6" />
                <circle cx="330" cy="65" r="9" stroke="#28594a" strokeWidth="1.7" fill="#d2ff54" />
              </g>
            </svg>
            <span>
              <Icon id="home" /> {role}
            </span>
            <button
              type="button"
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Close welcome"
              onClick={() => ref.current?.close()}
            >
              ✕
            </button>
          </header>
          <section>
            <h2 id="welcome-title">
              The future of padel
              <br /> data science is here.
            </h2>
            <div className={css.welcomeLine}>
              And <span>you’re building it</span>
              {name ? ', ' + name : ''}.
            </div>
            <p id="welcome-message">
              Everyone sees the winning smash. Your work helps players and coaches spot the lob that made it
              possible.
            </p>
            <button
              type="button"
              className="ui-btn"
              data-variant="primary"
              onClick={() => ref.current?.close()}
            >
              Let’s get started
            </button>
          </section>
        </div>
      ) : null}
    </dialog>
  )
}
