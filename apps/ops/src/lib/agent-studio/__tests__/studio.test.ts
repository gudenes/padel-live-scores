// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import Studio from '@/app/(app)/agent-studio/Studio'
import { defaults } from '../store'
import type { StudioRequest } from '../types'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('uses draft guardrails in a test before explicitly saving, then clears the session', async () => {
  const config = defaults('vision')
  const actions: StudioRequest[] = []
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
    const req = JSON.parse(String(init.body))
    actions.push(req)
    return Response.json(
      req.action === 'load'
        ? { revision: 0, settings: config, models: [config.reply], ready: true, memory: '', versions: [] }
        : req.action === 'run'
          ? {
              answer: 'Sample feedback',
              trace: [{ step: 'Guardrails', summary: 'Released' }],
              blocked: false,
              sources: [],
              elapsed: 2,
              inputTokens: 10,
              outputTokens: 20,
            }
          : { revision: 1 },
    )
  })
  render(createElement(Studio))
  fireEvent.click(await screen.findByText('Guardrails', { selector: 'button' }))
  fireEvent.click(screen.getByText('Require a cited source'))
  fireEvent.change(screen.getByLabelText('Test message'), { target: { value: 'My question' } })
  fireEvent.click(screen.getByText('Send'))
  await screen.findByText('Sample feedback')
  expect(actions.map((a) => a.action)).toEqual(['load', 'run'])
  expect(actions[1]).toMatchObject({ settings: { citations: true }, question: 'My question', history: [] })
  fireEvent.click(screen.getByText('Save version'))
  await screen.findByText('Saved version 1 for Vision.')
  expect(actions[2]).toMatchObject({
    action: 'save',
    revision: 0,
    profile: 'vision',
    settings: { citations: true },
  })
  fireEvent.click(screen.getByText('New session'))
  expect(screen.queryByText('Sample feedback')).toBeNull()
}, 15000)
