// @vitest-environment jsdom
import { createElement } from 'react'
import { it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, screen, fireEvent } from '@testing-library/react'
import { StaffProfileEditor } from '../StaffProfileEditor'
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
const send = vi.fn()
beforeEach(() => {
  vi.stubGlobal('fetch', send)
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
  render(
    createElement(StaffProfileEditor, {
      profile: { name: 'Alice', role: 'Viewer', account: 'me' },
      email: 'account@example.org',
      onDismiss: vi.fn(),
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
it('allows changing the name without sending email or role and refreshes the current page', async () => {
  const input = screen.getByRole('textbox', { name: 'Display name' })
  const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  fireEvent.change(input, { target: { value: '   ' } })
  expect(save.disabled).toBe(true)
  fireEvent.change(input, { target: { value: '  Ada   Smith ' } })
  send.mockResolvedValueOnce({ ok: true, json: async () => ({ name: 'Ada Smith' }) })
  fireEvent.click(save)
  expect(await screen.findByRole('status')).toBeTruthy()
  expect(send).toHaveBeenCalledWith(
    '/api/internal/staff-profile',
    expect.objectContaining({
      body: '{"name":"Ada Smith"}',
      headers: expect.objectContaining({ 'x-profile-account': 'me' }),
    }),
  )
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(save.disabled).toBe(true)
})
it('keeps the draft on error and lets the user retry or cancel', async () => {
  const input = screen.getByRole('textbox') as HTMLInputElement
  fireEvent.change(input, { target: { value: 'Dana' } })
  send.mockRejectedValueOnce(Error('Offline'))
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(input.value).toBe('Dana')
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('previews the formatted name and initials without saving or changing account details', () => {
  const input = screen.getByRole('textbox', { name: 'Display name' })
  fireEvent.change(input, { target: { value: '  Ana  García ' } })
  expect(screen.getByText('Ana García')).toBeTruthy()
  expect(screen.getByText('AG')).toBeTruthy()
  expect(screen.getByText('Viewer')).toBeTruthy()
  expect(screen.getByText('account@example.org')).toBeTruthy()
  fireEvent.change(input, { target: { value: '' } })
  expect(screen.getByText('Alice')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toBe('Enter a display name.')
  expect(send).not.toHaveBeenCalled()
})
