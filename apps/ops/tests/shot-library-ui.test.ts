// @vitest-environment jsdom
import { createElement } from 'react'
import { afterEach, it, expect, vi } from 'vitest'
import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
  waitFor,
} from '@testing-library/react'
import ShotLibrary from '@/app/(app)/shot-library/ShotLibrary'
import { type Entry, pending } from '@/lib/shot-library'

const item = (id: string): Entry => ({
  evidence: {
    id,
    shot: 'Forehand',
    source: 'abcde123456',
    side: 'forehand',
    hand: 'right',
    view: 'Front',
    scope: 'Full body',
    cue: 'Visual cue',
    proposal: 'Excellent',
    evidenceType: 'Lesson',
    start: 2,
    end: 6,
    times: [2.1, 3, 4, 5, 5.9],
    poses: Array(5).fill(Array(17).fill(null)),
    values: Array(5).fill([null, 170, 1, null]),
  },
  review: pending,
  revision: 1,
  playable: true,
  bundle: true,
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('hides suggestions until requested and saves the selected clip, phase measurements and review together', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  const a = item('EX002'),
    b = item('EX004')
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    if (options.method === 'PATCH')
      return Response.json({
        ...b,
        revision: 2,
        review: JSON.parse(String(options.body)).review,
      })
    return Response.json(
      url.includes('?')
        ? { ...b, original: b.evidence, history: [] }
        : { items: [a, b] },
    )
  })
  vi.stubGlobal('fetch', fetcher)
  render(createElement(ShotLibrary))
  await screen.findByText('EX002')
  expect(screen.queryByText('Visual cue')).toBeNull()
  fireEvent.click(screen.getByText('Show cues'))
  expect(screen.getAllByText('Visual cue')).toHaveLength(2)
  fireEvent.click(screen.getByText('Review B'))
  const dialog = within(await screen.findByRole('dialog'))
  expect(screen.queryByText('Visual cue')).toBeNull()
  fireEvent.click(dialog.getByText('Labels & measurements'))
  fireEvent.change(dialog.getByLabelText('Right knee (°)'), {
    target: { value: '142' },
  })
  fireEvent.click(dialog.getByRole('button', { name: 'Average' }))
  fireEvent.change(dialog.getByLabelText('Review notes'), {
    target: { value: 'Improved balance' },
  })
  await waitFor(() =>
    expect(
      (dialog.getByText('Save review') as HTMLButtonElement).disabled,
    ).toBe(false),
  )
  fireEvent.click(dialog.getByText('Save review'))
  await screen.findByText(/EX004 saved/)
  const patch = JSON.parse(
    String(fetcher.mock.calls.find((c) => c[1].method === 'PATCH')?.[1].body),
  )
  expect(patch.id).toBe('EX004')
  expect(patch.edits.values[2][1]).toBe(142)
  expect(patch.review.grade).toBe('Average')
  fireEvent.click(screen.getByText('Browse'))
  fireEvent.change(screen.getByLabelText('Review status filter'), {
    target: { value: 'Reviewed' },
  })
  expect(screen.getByText('1 of 2 clips')).toBeTruthy()
})

it('steps through tracked frames and recomputes the selected phase without restoring a withheld elbow', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  const a = item('EX002')
  a.analysis = { state: 'Ready', mode: 'new', attempt: 1, frames: 40 }
  a.evidence.shot = 'Bandeja'
  const samples = Array.from({ length: 40 }, (_, i) => ({
    local_s: i / 10,
    pose: Array(17).fill([0.3, 0.4]),
    values: [0.3, 120 + i, 1, 122],
  }))
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(
      url.includes('?')
        ? {
            ...a,
            samples,
            original: a.evidence,
            suggestion: a.evidence,
            history: [],
          }
        : { items: [a] },
    ),
  )
  render(createElement(ShotLibrary))
  fireEvent.click(await screen.findByText('Review A'))
  const dialog = within(await screen.findByRole('dialog'))
  fireEvent.click(await dialog.findByText('Next frame'))
  fireEvent.click(dialog.getByText('Labels & measurements'))
  expect((dialog.getByLabelText('Time (s)') as HTMLInputElement).value).toBe(
    '4.1',
  )
  expect(
    (dialog.getByLabelText('Right knee (°)') as HTMLInputElement).value,
  ).toBe('141')
  expect(
    (dialog.getByLabelText('Hitting elbow (°)') as HTMLInputElement).value,
  ).toBe('')
  fireEvent.change(dialog.getByLabelText('Tracked frame'), {
    target: { value: '30' },
  })
  expect((dialog.getByLabelText('Time (s)') as HTMLInputElement).value).toBe(
    '4.1',
  )
})

it('separates lob sides, pairs an error with a correction and filters by teaching role', async () => {
  const items = ['EX002', 'EX004', 'EX009'].map(item)
  for (const [i, e] of items.entries()) {
    e.evidence.shot = 'Lob'
    e.evidence.side = i === 1 ? 'forehand' : 'backhand'
    e.evidence.referenceRole =
      i === 0 ? 'Error' : i === 1 ? 'Gold reference' : 'Correction'
  }
  vi.stubGlobal('fetch', async () => Response.json({ items }))
  render(createElement(ShotLibrary))
  await screen.findByText('EX009')
  expect((screen.getByLabelText('Shot type') as HTMLSelectElement).value).toBe(
    'Backhand lob',
  )
  expect(screen.queryByText('EX004')).toBeNull()
  fireEvent.click(screen.getByText('Browse'))
  fireEvent.change(screen.getByLabelText('Teaching role filter'), {
    target: { value: 'Gold reference' },
  })
  expect(screen.getByText('1 of 3 clips')).toBeTruthy()
  expect(screen.getByText('Forehand lob · EX004')).toBeTruthy()
})
