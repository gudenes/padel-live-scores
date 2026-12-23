'use client'

import { useLayoutEffect, useRef } from 'react'

const ease = 'cubic-bezier(.18,.8,.24,1)'
function motion() {
  return (
    typeof Element.prototype.animate === 'function' &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

export function useMetricMotion(view: string, arranging: boolean, rows: { id: string }[], sort: string) {
  const tabs = useRef<HTMLDivElement>(null)
  const table = useRef<HTMLTableElement>(null)
  const positions = useRef(new Map<string, number>())
  const previousSort = useRef(sort)
  const previousRows = useRef<typeof rows | null>(null)
  const previousView = useRef(view)
  const previousTab = useRef(0)

  useLayoutEffect(() => {
    const rail = tabs.current
    const active = rail?.querySelector<HTMLElement>('[aria-pressed=true]')
    const indicator = rail?.querySelector<HTMLElement>('[data-indicator]')
    if (!rail || !active || !indicator) return
    const measure = () => {
      indicator.style.width = active.offsetWidth + 'px'
      indicator.style.transform = 'translateX(' + active.offsetLeft + 'px)'
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    for (const button of rail.querySelectorAll('button')) observer.observe(button)
    return () => observer.disconnect()
  }, [view, arranging])

  useLayoutEffect(() => {
    if (arranging) return
    const el = table.current
    const active = tabs.current?.querySelector<HTMLElement>('[aria-pressed=true]')
    const offset = active?.offsetLeft ?? 0
    const direction = offset >= previousTab.current ? 1 : -1
    const change = previousView.current !== view
    previousView.current = view
    previousTab.current = offset
    if (!change || !el || !motion()) return
    const frame = el.parentElement!
    frame.scrollLeft = 0
    const bounds = frame.getBoundingClientRect()
    // Measure the headers once. Keep the player column still and skip off-screen cells.
    const columns = Array.from(el.rows[0].cells).filter(
      (c) => c.cellIndex > 0 && c.offsetLeft < frame.clientWidth,
    )
    const visible = Array.from(el.rows).filter(
      (row) =>
        row.offsetTop + bounds.top < window.innerHeight && row.offsetTop + row.offsetHeight + bounds.top > 0,
    )
    const animations: Animation[] = []
    for (const row of visible) {
      for (const column of columns) {
        const index = column.cellIndex
        const lag = direction === 1 ? index - 1 : columns.length - index
        const cell = row.cells[index]
        animations.push(
          cell.animate(
            [
              { opacity: 0.08, translate: direction * 15 + 'px 4px' },
              { opacity: 1, translate: '0px 0px' },
            ],
            { duration: 285, delay: Math.min(6, lag) * 18, easing: ease, fill: 'backwards' },
          ),
        )
      }
    }
    return () => animations.forEach((animation) => animation.cancel())
  }, [view, arranging])

  useLayoutEffect(() => {
    const el = table.current
    // The URL changes immediately. Play the reorder only when its new rows arrive.
    if (previousRows.current === rows) return
    previousRows.current = rows
    const prior = positions.current
    positions.current = new Map(rows.map((r, i) => [r.id, i]))
    const changed = previousSort.current !== sort
    previousSort.current = sort
    if (!changed || !el || arranging || !motion()) return
    const body = el.tBodies[0]
    const animations = Array.from(body.rows).map((tr, i) => {
      const before = prior.get(rows[i].id)
      const delta = before === undefined ? 10 : Math.max(-45, Math.min(45, (before - i) * tr.offsetHeight))
      return tr.animate(
        [
          { translate: '0px ' + delta + 'px', opacity: 0.28 },
          { translate: '0px 0px', opacity: 1 },
        ],
        { duration: 300, delay: Math.min(i, 12) * 9, easing: ease, fill: 'backwards' },
      )
    })
    return () => animations.forEach((animation) => animation.cancel())
  }, [rows, sort, arranging])
  return { tabs, table }
}
