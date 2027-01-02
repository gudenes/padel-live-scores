// @vitest-environment jsdom
import { createElement, useState } from 'react'
import { cleanup, render, screen, fireEvent, act, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Entry, Point } from '../catalog'
import Explorer from '../Explorer'
import Loading from '../loading'

const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(location.search),
}))
vi.mock('next/image', () => ({
  default: ({ src, alt, onLoad, onError }: React.ImgHTMLAttributes<HTMLImageElement>) =>
    createElement('img', { src, alt, onLoad, onError }),
}))
vi.mock('next/link', () => ({
  default: ({ children }: { children: React.ReactNode }) => createElement('span', null, children),
}))
const entries: Entry[] = ['Final', 'Quarterfinal'].map((name) => ({
  id: name,
  video: 'video-' + name,
  revision: 1,
  tournament: 'Barcelona',
  tournamentId: 'bcn',
  label: name,
  detail: 'December',
  players: [{ id: 'a', name: 'Agustin Tapia' }],
}))
const points: Point[] = [
  {
    number: 1,
    stakes: undefined,
    score: undefined,
    set: 1,
    start: 5,
    end: 9,
    id: 'rally',
    items: [
      { index: 0, time: 8, slot: 0, shot: 'lob', side: '', style: '', outcome: 'winner', previous: '' },
    ],
  },
]
function explorer(current = entries[0], frames = true) {
  return createElement(Explorer, {
    key: current.video,
    current,
    entries,
    frames,
    points,
    available: true,
    canCreate: false,
    canReview: false,
    initialPlayer: '',
    picks: [],
  })
}
afterEach(() => {
  cleanup()
  router.push.mockReset()
  history.replaceState(null, '', '/')
})
it('announces the initial load without rendering fake shot controls', () => {
  const { container } = render(createElement(Loading))
  const status = screen.getByRole('status')
  expect(status.textContent).toBe('Loading match library…')
  expect(status.closest('article')).toBeNull()
  expect(status.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  expect(container.querySelectorAll('article')).toHaveLength(3)
  expect(screen.queryAllByRole('button')).toHaveLength(0)
})
it('replaces pending images with decoded frames or the shot label', () => {
  const { container, rerender } = render(explorer())
  const img = container.querySelector('img')!
  expect(img.parentElement?.hasAttribute('data-pending')).toBe(true)
  fireEvent.load(img)
  expect(img.parentElement?.hasAttribute('data-pending')).toBe(false)
  rerender(explorer(entries[1]))
  const next = container.querySelector('img')!
  expect(next.src).toContain('video-Quarterfinal')
  fireEvent.error(next)
  expect(container.querySelector('img')).toBeNull()
  expect(within(screen.getByRole('group', { name: 'Match highlights' })).getByText('Lob')).toBeTruthy()
  rerender(explorer(entries[0], false))
  expect(container.querySelector('[data-pending]')).toBeNull()
  expect(within(screen.getByRole('group', { name: 'Match highlights' })).getByText('Lob')).toBeTruthy()
})
it('removes old shots as soon as the user requests the other match', async () => {
  let finish!: () => void
  const ready = new Promise<void>((resolve) => {
    finish = resolve
  })
  function Library() {
    const [opening, setOpening] = useState(false)
    router.push.mockImplementation(() => setOpening(true))
    if (opening) throw ready
    return explorer()
  }
  const { container, unmount } = render(createElement(Library))
  expect(container.querySelector('img')?.src).toContain('video-Final')
  fireEvent.click(screen.getByRole('button', { name: /Match Final/ }))
  fireEvent.click(screen.getByRole('option', { name: /Quarterfinal/ }))
  expect(router.push).toHaveBeenCalledWith('/scouting/shot-explorer?match=Quarterfinal&view=moments')
  const status = screen.getByRole('status')
  expect(status.textContent).toBe('Loading match library…')
  expect(status.closest('article')).toBeNull()
  expect(status.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  expect(container.querySelector('img')).toBeNull()
  expect(screen.getByRole('button', { name: /Match Quarterfinal/ }).hasAttribute('disabled')).toBe(true)
  unmount()
  await act(async () => finish())
})

it('keeps shot search separate from rally duration and switches without fetching a match', () => {
  const { rerender } = render(explorer())
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  expect(screen.queryByRole('button', { name: /my reel/i })).toBeNull()
  const library = screen.getByRole('group', { name: 'Library view' })
  expect(library.closest('[data-shift]')).toBeNull()
  click('30s+')
  expect(screen.getByText('No rallies match this duration.')).toBeTruthy()
  click('Shots')
  rerender(explorer())
  expect(library.closest('[data-shift]')?.getAttribute('data-shift')).toBe('shots')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Tapia' } })
  expect(screen.getByRole('heading', { name: 'Results 1' })).toBeTruthy()
  click('Moments')
  rerender(explorer())
  expect(library.closest('[data-shift]')?.getAttribute('data-shift')).toBe('moments')
  expect(screen.getByText('No rallies match this duration.')).toBeTruthy()
  click('Under 15s')
  expect(screen.getByRole('heading', { name: 'Rallies 1' })).toBeTruthy()
  click('Shots')
  rerender(explorer())
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Tapia')
  expect(router.push).not.toHaveBeenCalled()
})
