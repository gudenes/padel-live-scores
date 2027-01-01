// @vitest-environment jsdom
import { createElement as h } from 'react'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HighlightDeck, ShotRail } from '../ShotRail'

afterEach(cleanup)

function highlights() {
  const step = vi.fn(),
    open = vi.fn()
  render(h(HighlightDeck, { index: 0, total: 7, step, children: h('button', { onClick: open }, 'Play') }))
  const deck = screen.getByRole('group')
  deck.setPointerCapture = vi.fn()
  return { step, open, deck, card: screen.getByText('Play') }
}
function pointer(el: HTMLElement, type: string, x: number, y = 0, pointerType = 'mouse') {
  const e = new MouseEvent('pointer' + type, { bubbles: true, clientX: x, clientY: y })
  Object.assign(e, { isPrimary: true, pointerId: 1, pointerType })
  fireEvent(el, e)
}

it('advances once per horizontal trackpad gesture, leaving vertical scrolling and zoom alone', () => {
  const { step, deck } = highlights()
  expect(fireEvent.wheel(deck, { deltaY: 50, deltaX: 10, cancelable: true })).toBe(true)
  expect(fireEvent.wheel(deck, { deltaX: 90, ctrlKey: true, cancelable: true })).toBe(true)
  for (const deltaX of [10, 25, 45, 28, 12]) fireEvent.wheel(deck, { deltaX })
  expect(step.mock.calls).toEqual([[1]])
  fireEvent.keyDown(deck, { key: 'ArrowLeft' })
  expect(step).toHaveBeenLastCalledWith(-1)
})

it('swipes the deck without playing a clip and still accepts a tap afterwards', () => {
  const { card, step, open, deck } = highlights()
  pointer(card, 'down', 150, 0, 'touch')
  pointer(card, 'move', 50, 0, 'touch')
  expect(deck.hasAttribute('data-dragging')).toBe(true)
  pointer(deck, 'up', 50, 0, 'touch')
  fireEvent.click(card, { detail: 1 })
  expect(step.mock.calls).toEqual([[1]])
  expect(open).not.toHaveBeenCalled()
  pointer(card, 'down', 100)
  pointer(card, 'move', 103)
  pointer(card, 'up', 103)
  fireEvent.click(card, { detail: 1 })
  expect(open).toHaveBeenCalledTimes(1)
})
it('ignores vertical, cancelled and short swipes', () => {
  const { card, step, deck } = highlights()
  for (const [x, y] of [
    [15, 130],
    [24, 2],
    [70, 0],
  ]) {
    pointer(card, 'down', 0)
    pointer(card, 'move', x, y)
    pointer(deck, x === 70 ? 'cancel' : 'up', x, y)
  }
  expect(step).not.toHaveBeenCalled()
  expect(deck.hasAttribute('data-dragging')).toBe(false)
})
it('drags the row with a mouse, keeps native touch and adds more shots near the end', () => {
  const open = vi.fn()
  render(
    h(ShotRail, {
      name: 'Shots',
      total: 27,
      render: (limit) =>
        Array.from({ length: Math.min(limit, 27) }, (_, i) =>
          h('article', { key: i }, h('button', { onClick: open }, String(i))),
        ),
    }),
  )
  const row = screen.getByRole('group')
  Object.defineProperties(row, { clientWidth: { value: 500 }, scrollWidth: { value: 2000 } })
  row.setPointerCapture = vi.fn()
  const first = screen.getByText('0')
  pointer(first, 'down', 200, 0, 'touch')
  pointer(first, 'move', 20, 0, 'touch')
  expect(row.scrollLeft).toBe(0)
  row.scrollTo = vi.fn()
  vi.spyOn(row.children[1], 'getBoundingClientRect').mockReturnValue({ left: 218 } as DOMRect)
  pointer(first, 'down', 200)
  pointer(row, 'move', 150)
  expect(row.scrollLeft).toBe(50)
  pointer(row, 'up', 150)
  fireEvent.click(first, { detail: 1 })
  expect(open).not.toHaveBeenCalled()
  expect(row.scrollTo).toHaveBeenCalledWith({ left: 218 })
  expect(screen.queryByText('26')).toBeNull()
  row.scrollLeft = 1300
  fireEvent.scroll(row)
  expect(screen.getByText('26')).toBeTruthy()
  row.scrollLeft = 1500
  fireEvent.scroll(row)
  expect((screen.getByLabelText('Next Shots') as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByLabelText('Previous Shots') as HTMLButtonElement).disabled).toBe(false)
})
