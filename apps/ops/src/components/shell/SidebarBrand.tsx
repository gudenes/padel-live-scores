'use client'

import { useRef, type MouseEvent } from 'react'
import { Button } from '../ui'

// Same seven points and connections as the Padel Labs site intro.
function LabsMark() {
  return (
    <svg
      aria-hidden="true"
      className="side-mark"
      viewBox="0 0 48 48"
      width="38"
      height="38"
      fill="currentColor"
    >
      <path
        d="M8.4 33V15L24 6 39.6 15 M8.4 33 24 42 39.6 33 M24 6V42 M24 24 8.4 33 M24 24 39.6 33 M24 24 39.6 15 M24 6 8.4 33 M24 6 30.24 16.8 M33.36 22.2 39.6 33 M8.4 15 14.64 25.8 M17.76 31.2 24 42"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="24" cy="6" r="3.7" />
      <circle cx="39.6" cy="15" r="3.7" />
      <circle cx="39.6" cy="33" r="3.7" />
      <circle cx="24" cy="42" r="3.7" />
      <circle cx="8.4" cy="33" r="3.7" />
      <circle cx="8.4" cy="15" r="3.7" />
      <circle cx="24" cy="24" r="4.5" />
    </svg>
  )
}

const tapsRequired = 5
const windowMs = 4000

export default function SidebarBrand({ compact }: { compact: boolean }) {
  const taps = useRef<number[]>([])
  const invitation = useRef<HTMLDialogElement>(null)

  function tap(event: MouseEvent<HTMLButtonElement>) {
    const now = performance.now()
    taps.current = taps.current.filter((time) => now - time <= windowMs)
    taps.current.push(now)
    if (taps.current.length >= tapsRequired) {
      taps.current = []
      invitation.current?.showModal()
      return
    }

    // Animate scale separately so the sidebar's rotation can finish uninterrupted.
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      event.currentTarget
        .querySelector('svg')
        ?.animate?.([{ scale: '1' }, { scale: '.87' }, { scale: '1.1' }, { scale: '1' }], {
          duration: 260,
          easing: 'ease-out',
        })
    }
  }

  return (
    <>
      <button
        type="button"
        className="ui-btn side-brand"
        data-variant="ghost"
        aria-label="Padel Labs"
        aria-haspopup="dialog"
        onClick={tap}
        onBlur={() => {
          taps.current = []
        }}
        onKeyDown={(event) => {
          if (event.repeat && event.key === 'Enter') event.preventDefault()
        }}
      >
        <LabsMark key={compact ? 'compact' : 'expanded'} />
        <span className="side-wordmark" aria-hidden="true">
          <span className="side-padel" />
          <span className="side-labs" />
        </span>
      </button>
      <dialog
        className="labs-invite"
        ref={invitation}
        aria-labelledby="labs-invite-title"
        aria-describedby="labs-invite-description"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
      >
        <div>
          <div className="labs-celebration" aria-hidden="true">
            <svg
              className="labs-sparks"
              viewBox="0 0 220 112"
              fill="none"
              strokeLinecap="round"
              strokeWidth="3"
            >
              <path
                stroke="currentColor"
                d="M75 26l-6-8 M49 53l-11-2 M73 88l-5 6 M148 26l7-9 M171 57l11-2 M147 88l8 7"
              />
              <path stroke="white" d="M57 35l-4-3 M53 74l-7 3 M164 35l6-3 M166 74l3 2" />
              <path stroke="currentColor" strokeWidth="2" d="M29 73h10 M34 68v10 M183 35h10 M188 30v10" />
            </svg>
            <LabsMark />
          </div>
          <div className="labs-invite-body">
            <h2 id="labs-invite-title">Congratulations!</h2>
            <p id="labs-invite-description">
              You found our hidden invitation. Want to help build Padel Labs? Tell us what you’d love to work
              on.
            </p>
            <div className="labs-invite-actions">
              <Button type="button" variant="ghost" onClick={() => invitation.current?.close()}>
                Maybe later
              </Button>
              <a
                className="ui-btn"
                data-variant="primary"
                href="https://www.linkedin.com/company/padel-labs"
                target="_blank"
                rel="noopener noreferrer"
              >
                Connect on LinkedIn <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </div>
      </dialog>
    </>
  )
}
