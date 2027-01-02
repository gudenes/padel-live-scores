// @vitest-environment jsdom
import { createElement as h } from 'react'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { animatePlayer } from '../playerMotion'
import Viewer from '../Viewer'
import { flatten } from '../catalog'

vi.mock('next/link', () => ({ default: 'a' }))

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function stage() {
  const tile = document.createElement('span')
  const dialog = document.createElement('dialog')
  const video = document.createElement('video')
  document.body.append(tile, dialog)
  dialog.append(video)
  tile.getBoundingClientRect = () => new DOMRect(40, 510, 200, 112.5)
  dialog.getBoundingClientRect = () => new DOMRect(100, 40, 840, 700)
  video.getBoundingClientRect = () => new DOMRect(120, 160, 800, 450)
  const animate = vi.fn()
  dialog.animate = animate
  return { tile, dialog, animate }
}

it('maps the video rectangle to the exact thumbnail and remeasures it on close', () => {
  const { tile, dialog, animate } = stage()
  animatePlayer(dialog, tile)
  const [start, end] = animate.mock.calls[0][0]
  expect(start.transform).toBe('translate(-65px, 440px) scale(0.25, 0.25)')
  expect(start.clipPath).toBe('inset(120px 20px 130px 20px round 44px)')
  tile.getBoundingClientRect = () => new DOMRect(140, 310, 200, 112.5)
  animatePlayer(dialog, tile, true)
  const [expanded, collapsed] = animate.mock.calls[1][0]
  expect(expanded).toEqual(end)
  expect(collapsed.transform).toBe('translate(35px, 240px) scale(0.25, 0.25)')
})

it('uses a fade for Play all and detached tiles, and skips motion when requested', () => {
  const { tile, dialog, animate } = stage()
  animatePlayer(dialog, undefined)
  tile.remove()
  animatePlayer(dialog, tile, true)
  expect(animate.mock.calls.map(([frames]) => frames)).toEqual(
    Array(2).fill([{ opacity: 0 }, { opacity: 1 }]),
  )
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  expect(animatePlayer(dialog, tile)).toBeNull()
  expect(animate).toHaveBeenCalledTimes(2)
})

it('reverses an opening animation on early Escape and ignores repeated dismissals', () => {
  const animation = {
    playState: 'running',
    reverse: vi.fn(),
    cancel: vi.fn(),
    onfinish: null as (() => void) | null,
  }
  const proto = HTMLDialogElement.prototype
  // jsdom does not implement native modal methods.
  proto.showModal = function () {
    this.open = true
    this.animate = () => animation as unknown as Animation
  }
  proto.close = () => {}
  HTMLElement.prototype.scrollIntoView = vi.fn()
  const clips = flatten(
    [
      {
        id: 'p',
        number: 1,
        stakes: undefined,
        score: undefined,
        set: 1,
        start: 1,
        end: 8,
        items: [
          { index: 0, time: 5, slot: 0, shot: 'lob', style: '', side: '', outcome: 'winner', previous: '' },
        ],
      },
    ],
    [{ id: 'p1', name: 'Player' }],
  )
  const close = vi.fn()
  render(
    h(Viewer, {
      canReview: false,
      entry: {
        id: 'm', video: 'v', revision: 1, tournament: 'Barcelona', tournamentId: 'bcn',
        label: 'Final', detail: 'December', players: [{ id: 'p1', name: 'Player' }],
      },
      list: clips,
      all: new Map([[clips[0].key, clips[0]]]),
      index: 0,
      auto: false,
      video: '',
      report: '/report',
      close,
    }),
  )
  const dialog = screen.getByRole('dialog')
  expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Close shot player' }))
  expect(animation.reverse).toHaveBeenCalledTimes(1)
  expect(close).not.toHaveBeenCalled()
  animation.onfinish?.()
  expect(close).toHaveBeenCalledTimes(1)
})
