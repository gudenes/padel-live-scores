// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { pollAdmin } from '../src/components/shell/admin-poll'

const fetchMock = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchMock.mockReset())
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it.each([401, 403])('stops polling and clears private UI after %i', async (status) => {
  fetchMock.mockResolvedValue({ status, ok: false })
  const clear = vi.fn()
  const stop = pollAdmin('/tasks', 10000, vi.fn(), clear, undefined, 'jobs')
  await vi.advanceTimersByTimeAsync(60000)
  window.dispatchEvent(new Event('jobs'))
  document.dispatchEvent(new Event('visibilitychange'))
  expect(clear).toHaveBeenCalledOnce()
  expect(fetchMock).toHaveBeenCalledOnce()
  stop()
})

it('backs off after a temporary outage, resumes and pauses when hidden', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  fetchMock
    .mockResolvedValueOnce({ status: 503, ok: false })
    .mockResolvedValue({ status: 200, ok: true, json: async () => 42 })
  const data = vi.fn(),
    clear = vi.fn()
  const stop = pollAdmin('/tasks', 10000, data, clear)
  expect(fetchMock).not.toHaveBeenCalled()
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(19999)
  expect(fetchMock).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1)
  expect(data).toHaveBeenCalledWith(42)
  expect(clear).not.toHaveBeenCalled()
  hidden.mockReturnValue(true)
  await vi.advanceTimersByTimeAsync(10000)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  stop()
})
