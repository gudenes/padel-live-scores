'use client'
import { useEffect, useRef, useId } from 'react'
import styles from './context-hint.module.css'

// Place inside a link or button. The browser's top layer escapes scrolling tables and dialogs.
export default function ContextHint({
  label,
  text,
  side = false,
}: {
  label: string
  text: string
  side?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const id = useId()
  useEffect(() => {
    const hint = ref.current,
      trigger = hint?.parentElement
    if (!hint || !trigger) return
    trigger.setAttribute('aria-describedby', id)
    const events = new AbortController()
    let visible: AbortController | undefined
    const hide = () => {
      visible?.abort()
      visible = undefined
      if (hint.popover && hint.matches(':popover-open')) hint.hidePopover()
      hint.hidden = true
    }
    const show = () => {
      if (visible) return
      visible = new AbortController()
      const { signal } = visible
      const rect = trigger.getBoundingClientRect()
      hint.hidden = false
      if (typeof hint.showPopover === 'function') {
        hint.popover = 'manual'
        hint.showPopover()
      }
      const { width, height } = hint.getBoundingClientRect()
      const left = side ? rect.right + 18 : rect.left + (rect.width - width) / 2
      const top = side
        ? rect.top + (rect.height - height) / 2
        : rect.bottom + height + 12 > window.innerHeight
          ? rect.top - height - 8
          : rect.bottom + 8
      hint.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px'
      hint.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px'
      window.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Escape') hide()
        },
        { signal },
      )
      window.addEventListener('scroll', hide, { signal, capture: true })
      window.addEventListener('resize', hide, { signal })
    }
    const options = { signal: events.signal }
    for (const name of ['mouseenter', 'focus']) trigger.addEventListener(name, show, options)
    for (const name of ['mouseleave', 'blur', 'pointercancel']) trigger.addEventListener(name, hide, options)
    trigger.addEventListener('click', side ? hide : show, options)
    return () => {
      events.abort()
      visible?.abort()
      trigger.removeAttribute('aria-describedby')
    }
  }, [side, id])
  return (
    <span hidden id={id} ref={ref} className={styles.hint} role="tooltip">
      <strong>{label}</strong>
      {text}
    </span>
  )
}
