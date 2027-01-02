import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { scouterRouteAllowed } from '@/lib/scouting-permissions'
import { POST } from '@/app/api/internal/home-welcome/route'
import { homeRelease } from '../welcome-release'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query: mocks.query }) }))
const path = '/api/internal/home-welcome'
const origin = 'https://admin.padellabs.tech'
const visit = (account = 'alice', source = origin) =>
  POST(
    new Request(origin + path, {
      method: 'POST',
      headers: { origin: source, 'x-home-account': account, 'x-home-release': homeRelease },
    }),
  )
beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production')
  mocks.auth.mockResolvedValue({ user: { id: 'alice', isScouter: true } })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})
it('authorizes only the new scouter POST route', () => {
  expect(scouterRouteAllowed(path, 'POST')).toBe(true)
  expect(scouterRouteAllowed(path, 'GET')).toBe(false)
  expect(scouterRouteAllowed(path, 'POST', true)).toBe(false)
})
it.each(['isOperator', 'isScouter'])('claims once for %s across two browsers', async (role) => {
  mocks.auth.mockResolvedValue({ user: { id: 'alice', [role]: true } })
  mocks.query.mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rowCount: 0 })
  expect(await (await visit()).json()).toEqual({ show: true })
  expect(await (await visit()).json()).toEqual({ show: false })
  expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining('on conflict do nothing'), [
    'alice',
    homeRelease,
  ])
})
it('blocks anonymous users, viewers, stale accounts and cross-site requests', async () => {
  expect((await visit('alice', 'https://outside.example')).status).toBe(403)
  expect((await visit('bob')).status).toBe(409)
  mocks.auth.mockResolvedValueOnce(null)
  expect((await visit()).status).toBe(401)
  mocks.auth.mockResolvedValueOnce({ user: { id: 'alice', isViewer: true } })
  expect((await visit()).status).toBe(403)
  expect(mocks.query).not.toHaveBeenCalled()
})
it('does not write to the hosted database from local development', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  expect((await visit()).status).toBe(404)
  expect(mocks.query).not.toHaveBeenCalled()
})
