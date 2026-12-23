'use client'

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { metrics, type MetricKey } from '@/lib/scouting/intelligence/player-metrics'
import css from './player-metrics.module.css'

export function Grip() {
  return (
    <span className={css.grip} data-grip="" title="Drag to reorder" aria-hidden>
      <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor">
        {[3, 8, 13].map((y) => (
          <g key={y}>
            <circle cx="2.5" cy={y} r="1.25" />
            <circle cx="7.5" cy={y} r="1.25" />
          </g>
        ))}
      </svg>
    </span>
  )
}

// Measure slots before moving any cells so a transition can't change its own drop target.
export function useMetricDrag(keys: MetricKey[], change: (keys: MetricKey[]) => void, vertical = false) {
  const cleanup = useRef<(() => void) | null>(null)
  const [message, announce] = useState('')
  useEffect(() => () => cleanup.current?.(), [keys])

  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= keys.length) return
    const next = [...keys]
    next.splice(to, 0, ...next.splice(from, 1))
    change(next)
    announce(metrics[keys[from]].label + ' moved to position ' + (to + 1) + ' of ' + keys.length)
  }

  function start(e: ReactPointerEvent<HTMLElement>, key: MetricKey) {
    const target = e.target as HTMLElement
    if (e.button !== 0 || e.isPrimary === false || keys.length < 2) return
    if (vertical && e.pointerType === 'touch' && !target.closest('[data-grip]')) return
    const source = e.currentTarget
    const container = source.closest<HTMLElement>('[data-reorder]')
    if (!container) return
    const items = Array.from(container.querySelectorAll<HTMLElement>('[data-metric]'))
    const from = keys.indexOf(key)
    const slots = items.map((el) => el.getBoundingClientRect())
    const originalScroll = vertical ? container.scrollTop : container.scrollLeft
    const slot = slots[from]
    const stride = slot.width + (vertical ? 0 : slots[1].left - slots[0].right)
    const pinned = vertical ? null : items[0].previousElementSibling
    const columns = vertical
      ? []
      : Array.from(container.querySelectorAll<HTMLTableRowElement>('tr')).reduce(
          (columns, row) => {
            for (let i = 1; i < row.cells.length; i++) columns[i - 1].push(row.cells[i])
            return columns
          },
          items.map(() => [] as HTMLTableCellElement[]),
        )
    const slotLeft =
      slot.left - container.getBoundingClientRect().left + originalScroll - container.clientLeft
    let gap: HTMLDivElement | undefined
    let dragging = false
    const { pointerId, clientX: startX, clientY: startY } = e
    cleanup.current?.()
    const controller = new AbortController()
    const opts = { signal: controller.signal, capture: true }
    let frame = 0,
      dest = -1,
      x = startX,
      y = startY
    let ghost: HTMLDivElement | undefined
    const mark = (index: number) => {
      if (dest === index) return
      if (dest >= 0) delete items[dest].dataset.drop
      dest = index
      if (dest >= 0 && dest !== from) items[dest].dataset.drop = dest < from ? 'before' : 'after'
      if (!vertical) {
        // Moving a wide metric past a narrow one shifts the intervening cells by
        // the width of the moving column, not by their own widths.
        columns.forEach((column, i) => {
          if (i === from) return
          const offset =
            dest < 0 ? 0 : i > from && i <= dest ? -stride : i < from && i >= dest ? stride : 0
          for (const cell of column) cell.style.transform = offset ? 'translateX(' + offset + 'px)' : ''
        })
        if (gap) {
          const offset =
            dest < 0 ? 0 : dest > from ? slots[dest].right - slot.right : slots[dest].left - slot.left
          gap.style.transform = 'translateX(' + offset + 'px)'
          gap.hidden = dest < 0
        }
      }
    }
    const position = () => {
      const bounds = container.getBoundingClientRect()
      const left = pinned?.getBoundingClientRect().right ?? bounds.left
      const inside =
        x >= left - 12 && x <= bounds.right + 12 && y >= bounds.top - 24 && y <= bounds.bottom + 12
      if (!vertical) {
        const dx = x - startX + container.scrollLeft - originalScroll
        for (const cell of columns[from]) cell.style.transform = 'translateX(' + dx + 'px)'
      }
      if (!inside) {
        mark(-1)
        return 0
      }
      const point = vertical ? y : x
      const min = vertical ? bounds.top : left,
        max = vertical ? bounds.bottom : bounds.right
      const offset = (vertical ? container.scrollTop : container.scrollLeft) - originalScroll
      let index = slots.findIndex((rect) => point + offset < (vertical ? rect.bottom : rect.right))
      if (index === -1) index = items.length - 1
      mark(index)
      return point < min + 32 ? -12 : point > max - 32 ? 12 : 0
    }
    const scroll = () => {
      const speed = position()
      if (!speed) return
      const prop = vertical ? 'scrollTop' : 'scrollLeft'
      const before = container[prop]
      if (
        !vertical &&
        speed > 0 &&
        container.scrollLeft >=
          originalScroll + slots[slots.length - 1].right - container.getBoundingClientRect().right
      )
        return
      container[prop] += speed
      if (container[prop] !== before) frame = requestAnimationFrame(scroll)
    }
    const stop = () => {
      controller.abort()
      cancelAnimationFrame(frame)
      mark(-1)
      ghost?.remove()
      gap?.remove()
      if (!vertical && dragging) {
        for (const cell of columns[from]) {
          delete cell.dataset.moving
          cell.style.transform = ''
        }
      }
      delete source.dataset.moving
      delete container.dataset.dragging
      if (source.hasPointerCapture?.(pointerId)) source.releasePointerCapture(pointerId)
      cleanup.current = null
    }
    cleanup.current = stop
    const update = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      x = event.clientX
      y = event.clientY
      if (!dragging) {
        if (Math.hypot(x - startX, y - startY) < 6) return
        dragging = true
        source.setPointerCapture?.(pointerId)
        source.dataset.moving = 'true'
        container.dataset.dragging = 'true'
        if (vertical) {
          ghost = document.createElement('div')
          ghost.className = css.ghost
          ghost.textContent = metrics[key].label
          container.appendChild(ghost)
        } else {
          for (const cell of columns[from]) cell.dataset.moving = 'true'
          gap = document.createElement('div')
          gap.className = css.landing
          gap.setAttribute('aria-hidden', 'true')
          gap.style.width = slot.width + 'px'
          gap.style.left = slotLeft + 'px'
          container.appendChild(gap)
        }
      }
      if (ghost) {
        ghost.setAttribute('aria-hidden', 'true')
        ghost.style.left =
          Math.max(8, Math.min(x - ghost.offsetWidth / 2, window.innerWidth - ghost.offsetWidth - 8)) + 'px'
        ghost.style.top = Math.max(8, y - 48) + 'px'
      }
      cancelAnimationFrame(frame)
      scroll()
    }
    window.addEventListener('pointermove', update, opts)
    window.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerId !== pointerId) return
        if (dragging) {
          x = event.clientX
          y = event.clientY
          position()
          const to = dest
          stop()
          move(from, to)
        } else stop()
      },
      opts,
    )
    window.addEventListener('pointercancel', stop, opts)
    window.addEventListener('resize', stop, opts)
    window.addEventListener('blur', stop, { signal: controller.signal })
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          stop()
        }
      },
      opts,
    )
  }
  return { start, move, message }
}
