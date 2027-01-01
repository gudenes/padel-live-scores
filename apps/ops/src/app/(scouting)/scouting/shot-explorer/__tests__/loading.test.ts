// @vitest-environment jsdom
import { createElement, useState } from 'react'
import { cleanup, render, screen, fireEvent, act } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Entry, Point } from '../catalog'
import Explorer from '../Explorer'
import Loading from '../loading'

const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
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
    user: 'test',
    available: true,
    canCreate: false,
    initialPlayer: '',
    picks: [],
  })
}
afterEach(() => {
  cleanup()
  router.push.mockReset()
})
it('announces the initial load without rendering fake shot controls', () => {
  const { container } = render(createElement(Loading))
  const status = screen.getByRole('status')
  expect(status.textContent).toContain('Loading shots')
  expect(status.closest('article')?.dataset.position).toBe('0')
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
  expect(screen.getByText('Lob')).toBeTruthy()
  rerender(explorer(entries[0], false))
  expect(container.querySelector('[data-pending]')).toBeNull()
  expect(screen.getByText('Lob')).toBeTruthy()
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
  const status = screen.getByRole('status')
  expect(status.textContent).toContain('Loading shots')
  expect(status.closest('article')?.dataset.position).toBe('0')
  expect(status.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  expect(container.querySelector('img')).toBeNull()
  expect(screen.getByRole('button', { name: /Match Quarterfinal/ }).hasAttribute('disabled')).toBe(true)
  unmount()
  await act(async () => finish())
})
