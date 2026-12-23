import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NextRequest, type NextFetchEvent } from 'next/server'
import { encode } from 'next-auth/jwt'
import { proxy } from '../src/proxy'
import { handlers } from '../src/lib/auth'

const query = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: 'admin.padellabs.tech', 'x-forwarded-proto': 'https' }),
}))

const secret = 'local-session-continuity-only-32-bytes'
const salt = 'authjs.session-token'
const request = (path: string, value: string) =>
  new NextRequest('https://admin.padellabs.tech' + path, {
    headers: { host: 'admin.padellabs.tech', 'x-forwarded-proto': 'https', cookie: salt + '=' + value },
  })
const event = {} as NextFetchEvent

beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', secret)
  vi.stubEnv('AUTH_GOOGLE_ID', 'test')
  vi.stubEnv('AUTH_GOOGLE_SECRET', 'test')
  vi.stubEnv('RESEND_API_KEY', 'test')
  query.mockReset()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

it('keeps an authenticated cookie across pool exhaustion and rechecks access after recovery', async () => {
  const token = await encode({ secret, salt, token: { userId: 'test-viewer' } })
  const path = '/api/internal/scouting-intelligence'
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  query.mockRejectedValue(new Error('(EMAXCONNSESSION) max clients reached in session mode'))
  const unavailable = await proxy(request(path, token), event)
  expect(unavailable?.status).toBe(503)
  expect(unavailable?.headers.get('retry-after')).toBe('3')
  expect(unavailable?.headers.get('x-middleware-next')).toBeNull()
  expect(warning).toHaveBeenCalled()
  const cookie = unavailable?.headers.getSetCookie().find((value) => value.startsWith(salt + '=')) ?? ''
  expect(cookie).not.toContain('Max-Age=0')
  const renewed = cookie.split(';')[0].slice(salt.length + 1)
  expect(renewed.length).toBeGreaterThan(0)
  const session = async () => (await handlers.GET(request('/api/auth/session', renewed))).json()
  expect(await session()).toMatchObject({
    accessUnavailable: true,
    user: { isOperator: false, isScouter: false, isViewer: false },
  })
  query.mockResolvedValue({ rows: [{ role: 'viewer' }] })
  expect((await proxy(request(path, renewed), event))?.status).toBe(200)
  expect((await proxy(request('/api/internal/lab-vision/tasks', renewed), event))?.status).toBe(403)
  expect(await session()).toMatchObject({ user: { id: 'test-viewer', isViewer: true, isOperator: false } })
  query.mockResolvedValue({ rows: [{ role: null }] })
  expect(await session()).toMatchObject({ user: { isViewer: false, isOperator: false, isScouter: false } })
})
