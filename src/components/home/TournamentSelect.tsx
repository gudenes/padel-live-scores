'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import styles from './TournamentFilters.module.css'

interface TournamentSelectProps<T extends number | string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  icon?: React.ReactNode
  disabled?: boolean
}

// Select-only combobox. Keep focus on the field while browsing options, including
// inside the modal sheet where Escape should dismiss the list first.
export default function TournamentSelect<T extends number | string>({
  label, value, options, onChange, icon = <CalendarIcon />, disabled,
}: TournamentSelectProps<T>) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const selected = options.findIndex(option => option.value === value)
  const open = cursor !== null && !disabled
  const active = cursor ?? selected
  const search = useRef({ prefix: '', time: 0 })

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setCursor(null)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [open])

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' })
  }, [active, open])

  function choose(index: number) {
    setCursor(null)
    const option = options[index]
    if (option && option.value !== value) onChange(option.value)
  }

  function handleKey(event: React.KeyboardEvent) {
    if (disabled || event.ctrlKey || event.metaKey) return
    const last = options.length - 1
    switch (event.key) {
      case 'Enter':
      case ' ':
        if (open) choose(active)
        else setCursor(selected)
        break
      case 'ArrowDown':
      case 'ArrowUp':
        setCursor(open ? Math.max(0, Math.min(last, active + (event.key === 'ArrowDown' ? 1 : -1))) : selected)
        break
      case 'Home': setCursor(0); break
      case 'End': setCursor(last); break
      case 'Escape':
        if (!open) return
        setCursor(null)
        event.stopPropagation()
        break
      default: {
        if (event.key.length !== 1 || event.altKey) return
        const now = Date.now()
        const previous = now - search.current.time < 750 ? search.current.prefix : ''
        const prefix = previous + event.key.toLocaleLowerCase()
        search.current = { prefix, time: now }
        const index = options.findIndex(option => option.label.toLocaleLowerCase().startsWith(prefix))
        if (index >= 0) setCursor(index)
      }
    }
    event.preventDefault()
  }

  return (
    <div className={styles.picker} ref={root}>
      <div
        role="combobox"
        className={styles.field}
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => { if (!disabled) setCursor(open ? null : selected) }}
        onKeyDown={handleKey}
        onBlur={() => setCursor(null)}
      >
        {icon}
        <span>{options[selected]?.label}</span>
        <Chevron />
      </div>
      {open && (
        <div role="listbox" aria-label={label} id={id} ref={list} className={styles.menu}
          onMouseDown={event => event.preventDefault()} onTouchStart={event => event.stopPropagation()}>
          {options.map((option, index) => (
            <div key={option.value} id={`${id}-${index}`} role="option"
              aria-selected={index === selected} data-active={index === active}
              onClick={() => choose(index)}>
              {option.label}
              {index === selected && (
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m5 12 4 4L19 6" />
                </svg>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function Chevron() {
  return (
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 10h18" />
    </svg>
  )
}
