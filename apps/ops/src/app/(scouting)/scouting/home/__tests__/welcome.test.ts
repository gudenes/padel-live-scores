// @vitest-environment jsdom
import { createElement, StrictMode } from 'react'
import { cleanup, render, screen, fireEvent, act } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HomeWelcome } from '../HomeWelcome'
const send = vi.fn()
const storage = new Map<string, string>()
const mount = async (account = 'alice') => {
  const ui = render(
    createElement(
      StrictMode,
      {},
      createElement(HomeWelcome, {
        account,
        name: account === 'alice' ? 'Alice' : undefined,
        role: account === 'alice' ? 'Administrator' : 'Scouter',
      }),
    ),
  )
  await act(async () => {
    await vi.advanceTimersByTimeAsync(32)
  })
  return ui
}
beforeEach(() => {
  vi.useFakeTimers()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  vi.stubGlobal('fetch', send)
})
afterEach(() => {
  cleanup()
  storage.clear()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
it('shows only once per account locally and handles both close controls', async () => {
  const first = await mount()
  expect(screen.getByText('Administrator')).toBeTruthy()
  expect(screen.getByText('you’re building it').parentElement?.textContent).toBe(
    'And you’re building it, Alice.',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Let’s get started' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  first.unmount()
  const second = await mount()
  expect(screen.queryByRole('dialog')).toBeNull()
  second.unmount()
  await mount('bob')
  expect(screen.getByRole('dialog', { name: 'The future of padel data science is here.' })).toBeTruthy()
  expect(screen.getByText('Scouter')).toBeTruthy()
  expect(screen.getByText('you’re building it').parentElement?.textContent).toBe('And you’re building it.')
  fireEvent.click(screen.getByRole('button', { name: 'Close welcome' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(send).not.toHaveBeenCalled()
})
it('asks once under Strict Mode and respects a prior visit on another device', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  send.mockResolvedValue({ ok: true, json: async () => ({ show: false }) })
  await mount()
  expect(send).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('recovers after an unavailable store without interrupting Home', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  send
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ show: true }) })
  const first = await mount()
  expect(screen.queryByRole('dialog')).toBeNull()
  first.unmount()
  await mount()
  expect(screen.getByRole('dialog')).toBeTruthy()
})
