import { useEffect, useEffectEvent, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import s from './explorer.module.css'

type Step = (direction: number) => void
type Drag = { id: number; x: number; y: number; left: number; moved: boolean }

function cardStride(rail: HTMLElement) {
  const [first, second] = rail.children
  return second ? second.getBoundingClientRect().left - first.getBoundingClientRect().left : 0
}

// Rows keep native touch scrolling and momentum. Only the overlapping highlight
// cards need custom touch handling because they rotate in place.
function useDrag(step?: Step) {
  const drag = useRef<Drag | null>(null)
  const suppress = useRef(false)
  function finish(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || e.pointerId !== start.id) return
    drag.current = null
    if (!start.moved) return
    const el = e.currentTarget
    delete el.dataset.dragging
    el.style.removeProperty('--pull')
    const dx = start.x - e.clientX
    if (e.type !== 'pointerup' || Math.abs(dx) < 36) return
    if (step) step(Math.sign(dx))
    else {
      // Make even a short, deliberate mouse swipe advance at least one card.
      const stride = cardStride(el)
      if (stride > 0) {
        const cards = Math.max(1, Math.round(Math.abs(dx) / stride))
        el.scrollTo({ left: start.left + Math.sign(dx) * cards * stride })
      }
    }
  }
  return {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (!e.isPrimary || e.button !== 0) return
      suppress.current = false
      const el = e.currentTarget
      if (!step && (e.pointerType === 'touch' || el.scrollWidth <= el.clientWidth)) return
      if ((e.target as Element).closest('button[aria-pressed]')) return
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, moved: false }
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const start = drag.current
      if (!start || start.id !== e.pointerId) return
      const dx = e.clientX - start.x
      const el = e.currentTarget
      if (!start.moved) {
        const dy = e.clientY - start.y
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return
        if (Math.abs(dx) < Math.abs(dy)) {
          drag.current = null
          return
        }
        start.moved = true
        suppress.current = true
        el.setPointerCapture(e.pointerId)
        el.dataset.dragging = ''
      }
      if (step) el.style.setProperty('--pull', Math.max(-100, Math.min(100, dx * 0.6)) + 'px')
      else el.scrollLeft = start.left - dx
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture(e: PointerEvent<HTMLDivElement>) {
      if (e.target === e.currentTarget) finish(e)
    },
    onPointerLeave(e: PointerEvent<HTMLDivElement>) {
      if (!drag.current?.moved) finish(e)
    },
    onClickCapture(e: React.MouseEvent) {
      if (suppress.current && e.detail > 0) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
  }
}

export function HighlightDeck({
  index,
  total,
  step,
  children,
}: {
  index: number
  total: number
  step: Step
  children: ReactNode
}) {
  const deck = useRef<HTMLDivElement>(null)
  const drag = useDrag(step)
  const advance = useEffectEvent(step)
  useEffect(() => {
    const el = deck.current
    if (!el || total < 2) return
    // A trackpad flick produces a stream of decaying wheel events.
    let last = -Infinity,
      distance = 0,
      advanced = false
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      event.preventDefault()
      if (event.timeStamp - last > 150) {
        distance = 0
        advanced = false
      }
      last = event.timeStamp
      distance += event.deltaX * (event.deltaMode === 0 ? 1 : 16)
      if (!advanced && Math.abs(distance) >= 32) {
        advanced = true
        advance(Math.sign(distance))
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [total])
  return (
    <>
      <div
        ref={deck}
        className={s.deck}
        role="group"
        aria-label="Match highlights"
        {...(total > 1 ? drag : {})}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          step(e.key === 'ArrowLeft' ? -1 : 1)
          requestAnimationFrame(() =>
            deck.current
              ?.querySelector<HTMLButtonElement>('[data-position="0"] button')
              ?.focus({ preventScroll: true }),
          )
        }}
      >
        {children}
      </div>
      {total > 1 && (
        <div className={s.position} aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} data-active={index === i} />
          ))}
        </div>
      )}
    </>
  )
}

export function ShotRail({
  name,
  total,
  render,
}: {
  name: string
  total: number
  render: (limit: number) => ReactNode
}) {
  const row = useRef<HTMLDivElement>(null)
  const drag = useDrag()
  const [limit, setLimit] = useState(20)
  const [edges, setEdges] = useState({ prev: false, next: false })
  useEffect(() => {
    const rail = row.current!
    function refresh() {
      const remaining = rail.scrollWidth - rail.clientWidth - rail.scrollLeft
      if (remaining < rail.clientWidth && limit < total) setLimit(limit + 20)
      const prev = rail.scrollLeft > 2
      const next = remaining > 2 || limit < total
      setEdges((old) => (old.prev === prev && old.next === next ? old : { prev, next }))
    }
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refresh) : null
    observer?.observe(rail)
    const frame = requestAnimationFrame(refresh)
    rail.addEventListener('scroll', refresh, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      rail.removeEventListener('scroll', refresh)
    }
  }, [limit, total])
  function page(direction: number) {
    const rail = row.current!
    const width = cardStride(rail)
    if (width > 0)
      rail.scrollBy({ left: direction * width * Math.max(1, Math.floor(rail.clientWidth / width)) })
  }
  return (
    <div className={s.rail} data-prev={edges.prev} data-next={edges.next}>
      <div
        ref={row}
        className={s.row}
        role="group"
        aria-label={name}
        {...drag}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          const card = (e.target as Element).closest('article')
          const next = e.key === 'ArrowLeft' ? card?.previousElementSibling : card?.nextElementSibling
          if (!next) return
          e.preventDefault()
          next.querySelector('button')?.focus({ preventScroll: true })
          next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }}
      >
        {render(limit)}
      </div>
      {[-1, 1].map((dir) => (
        <button
          className={'ui-btn ' + s.arrow}
          data-size="sm"
          data-variant="ghost"
          key={dir}
          data-direction={dir}
          disabled={dir === 1 ? !edges.next : !edges.prev}
          aria-label={(dir === 1 ? 'Next ' : 'Previous ') + name}
          onClick={() => page(dir)}
        >
          {dir === 1 ? '›' : '‹'}
        </button>
      ))}
    </div>
  )
}
