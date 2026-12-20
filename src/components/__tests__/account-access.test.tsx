// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PadelGeniusTeaser from '../PadelGeniusTeaser'
import { useInvite } from '@/hooks/useInvite'

const state = vi.hoisted(() => ({
  user: null as {id: string} | null, login: vi.fn(), read: vi.fn(), write: vi.fn(),
}))
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({user:state.user,loading:false}) }))
vi.mock('@/components/LoginSheetProvider', () => ({useLoginSheet: () => ({openLoginSheet:state.login})}))
vi.mock('@/lib/account-summary', () => ({accountSummary:state.read, accountAction:state.write}))
vi.mock('@/lib/activity-log', () => ({logActivity:vi.fn()}))
vi.mock('next-intl', () => ({useTranslations: () => (key:string) => key}))

beforeEach(() => {
  vi.stubGlobal('React',React)
  vi.resetAllMocks()
  state.user = {id:'owner'}
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('opens login without requesting private data when signed out', () => {
  state.user = null
  render(<PadelGeniusTeaser />)
  fireEvent.click(screen.getByRole('button'))
  expect(state.login).toHaveBeenCalledOnce()
  expect(state.read).not.toHaveBeenCalled()
  expect(state.write).not.toHaveBeenCalled()
})

it('preserves one-click opt-in and disables the button once confirmed', async () => {
  state.read.mockResolvedValue({geniusInterest:false})
  state.write.mockResolvedValue({geniusInterest:true})
  render(<PadelGeniusTeaser />)
  const button = screen.getByRole('button') as HTMLButtonElement
  await waitFor(() => expect(button.disabled).toBe(false))
  fireEvent.click(button)
  await screen.findByText(/youllBeNotified/)
  expect(button.disabled).toBe(true)
  expect(state.write).toHaveBeenCalledWith('owner','notify-genius')
})

it('reuses an existing invitation and clears it when the session changes', async () => {
  state.read.mockResolvedValueOnce({referralCode:'ABC123',counts:{referralCount:2}})
  const {result,rerender} = renderHook(() => useInvite())
  await waitFor(() => expect(result.current.inviteCount).toBe(2))
  expect(result.current.inviteUrl).toContain('?ref=ABC123')
  expect(state.write).not.toHaveBeenCalled()
  state.user = null
  rerender()
  expect(result.current.inviteUrl).not.toContain('ABC123')
  expect(result.current.inviteCount).toBe(0)
})

it('requests a first code only for a signed-in user without one', async () => {
  state.read.mockResolvedValue({referralCode:null})
  state.write.mockResolvedValue({referralCode:'CODE12',counts:{referralCount:0}})
  const {result} = renderHook(() => useInvite())
  await waitFor(() => expect(result.current.inviteUrl).toContain('?ref=CODE12'))
  expect(state.write).toHaveBeenCalledWith('owner','ensure-referral')
})
