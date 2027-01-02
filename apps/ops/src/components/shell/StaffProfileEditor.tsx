'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Icon } from '../IconSprite'
import { useRouter } from 'next/navigation'
import { displayName, type StaffProfile } from '@/lib/staff-display-name'
import css from './StaffProfileEditor.module.css'

// The seven linked points of the workspace mark, drawn over a curved tracking grid.
function NetworkCover() {
  const nodes = [
    [350, -3],
    [400, 26],
    [400, 84],
    [350, 113],
    [300, 84],
    [300, 26],
    [350, 55],
  ]
  return (
    <svg
      className={css.art}
      viewBox="0 0 480 120"
      preserveAspectRatio="xMaxYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <g className={css.grid}>
        {Array.from({ length: 16 }, (_, i) => (
          <path key={i} d={`M-12 ${151 - i * 3} C157 ${138 - i * 5} 241 ${-31 + i * 6} 498 ${41 + i * 7}`} />
        ))}
        <path d="M140 123 192 61 227 91 253 13 300 26 279 119 350 113 441 61 465 123 M192 61 253 13 350 -3 441 61 503 34 M227 91 300 84 253 13 211 -15 M400 26 435 -16 482 85 400 84 503 34 M300 26 227 91 279 119" />
      </g>
      <g className={css.orbit}>
        <path d="M300 26 350 -3 400 26 350 55 400 84 350 113 300 84 300 26 350 113 350 -3 300 84 350 55 M350 -3 400 84" />
        {nodes.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={i === 6 ? 15 : 8} fill="white" fillOpacity=".32" stroke="none" />
            <circle cx={x} cy={y} r={i === 6 ? 6 : 3} fill={i === 6 ? 'var(--lime)' : 'white'} />
          </g>
        ))}
      </g>
      {[
        [192, 61],
        [227, 91],
        [253, 13],
        [441, 61],
        [465, 118],
        [279, 119],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="2.5" fill="#fff" />
      ))}
    </svg>
  )
}

export function StaffProfileEditor({
  profile,
  email,
  onDismiss,
}: {
  profile: StaffProfile
  email: string | null
  onDismiss: () => void
}) {
  const router = useRouter()
  const ref = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState(profile.name)
  const [saved, setSaved] = useState(profile.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const clean = displayName(value)
  const changed = clean !== saved
  const previewName = clean || saved || 'Your name'
  const initials = (clean || saved || 'PL')
    .split(' ')
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toUpperCase()

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!changed || !clean || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await fetch('/api/internal/staff-profile', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-profile-account': profile.account },
        body: JSON.stringify({ name: clean }),
        signal: AbortSignal.timeout(12000),
      })
      const data = await result.json()
      if (!result.ok || !data.name) {
        setError(data.error || 'Could not save your name. Please try again.')
        return
      }
      setValue(data.name)
      setSaved(data.name)
      setSuccess(true)
      router.refresh()
    } catch {
      setError('Could not confirm the change. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      className={css.editor}
      ref={ref}
      aria-labelledby="edit-staff-profile"
      onClose={onDismiss}
      onClick={(event) => {
        if (event.target === event.currentTarget) ref.current?.close()
      }}
    >
      <form onSubmit={submit}>
        <div className={css.heading}>
          <NetworkCover />
          <h2 id="edit-staff-profile">Edit profile</h2>
          <button
            type="button"
            className="ui-btn"
            data-variant="ghost"
            aria-label="Close profile"
            onClick={() => ref.current?.close()}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="m4 4 10 10M14 4 4 14" />
            </svg>
          </button>
        </div>
        <div className={css.body}>
          <div className={css.identity}>
            <div className={css.avatar} aria-hidden="true">
              <span key={initials}>{initials}</span>
            </div>
            <span className={css.role}>
              <Icon id="users" />
              {profile.role}
            </span>
          </div>
          <div className={css.summary}>
            <strong title={previewName}>{previewName}</strong>
            {email && <p>{email}</p>}
          </div>
          <div className={css.label}>
            <label htmlFor="staff-name">Display name</label>
            <span aria-hidden="true">{value.length} / 80</span>
          </div>
          <div className={css.field}>
            <input
              id="staff-name"
              value={value}
              required
              maxLength={80}
              autoComplete="name"
              disabled={busy}
              placeholder="Your name"
              aria-describedby={clean ? 'name-hint' : 'name-error'}
              aria-invalid={!clean}
              onChange={(event) => {
                setValue(event.target.value)
                setError('')
                setSuccess(false)
              }}
            />
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 5 4 4M4 20l5-1L21 7a2.83 2.83 0 0 0-4-4L5 15z" />
            </svg>
          </div>
          {clean ? (
            <p id="name-hint">This is how you’ll appear in your Padel Labs workspace.</p>
          ) : (
            <p id="name-error" role="alert">
              {value.trim()
                ? 'Use a name without an email address or special tags.'
                : 'Enter a display name.'}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          {success && (
            <p role="status">
              <Icon id="check" />
              Display name saved{process.env.NODE_ENV === 'development' ? ' in this local preview' : ''}.
            </p>
          )}
        </div>
        <div className={css.actions}>
          <button type="button" className="ui-btn" data-variant="ghost" onClick={() => ref.current?.close()}>
            {success ? 'Done' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="ui-btn"
            data-variant="primary"
            disabled={!changed || !clean || busy}
          >
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
