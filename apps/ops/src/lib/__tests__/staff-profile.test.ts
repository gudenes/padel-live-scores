import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/internal/staff-profile/route'
import { staffProfile } from '@/lib/staff-profile'
import { scouterRouteAllowed } from '@/lib/scouting-permissions'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query: mocks.query }) }))
const endpoint = '/api/internal/staff-profile'
const origin = 'https://admin.padellabs.tech'
const save = (data: unknown, id = 'me', from = origin) =>
  POST(
    new Request(origin + endpoint, {
      method: 'POST',
      headers: { origin: from, 'content-type': 'application/json', 'x-profile-account': id },
      body: JSON.stringify(data),
    }),
  )
beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production')
  mocks.auth.mockResolvedValue({ user: { id: 'me', isScouter: true } })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

it.each(['isOperator', 'isScouter', 'isViewer'])(
  'allows %s to edit their own display name only',
  async (role) => {
    mocks.auth.mockResolvedValue({ user: { id: 'me', [role]: true } })
    const response = await save({ name: '  Luís   de Souza  ' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ name: 'Luís de Souza' })
    expect(mocks.query).toHaveBeenCalledWith(
      expect.stringMatching(/^insert into public.scouting_staff_profiles/),
      ['me', 'Luís de Souza'],
    )
  },
)
it('permits only POST for scoped roles and rejects stale accounts and denied sessions', async () => {
  expect(scouterRouteAllowed(endpoint, 'POST', true)).toBe(true)
  expect(scouterRouteAllowed(endpoint, 'GET', false)).toBe(false)
  expect((await save({ name: 'Alice' }, 'other')).status).toBe(409)
  expect((await save({ name: 'Alice' }, 'me', 'https://outside.example')).status).toBe(403)
  mocks.auth.mockResolvedValueOnce(null).mockResolvedValueOnce({ user: { id: 'me' } })
  expect((await save({ name: 'Alice' })).status).toBe(403)
  expect((await save({ name: 'Alice' })).status).toBe(403)
  expect(mocks.query).not.toHaveBeenCalled()
})
it('does not accept account IDs, role changes, blank or unsafe names', async () => {
  for (const data of [
    { name: 'Alice', role: 'admin' },
    { name: 'Bob', id: 'steve' },
    { name: 'abc@example.com' },
    { name: ' ' },
    { name: '<b>Bob</b>' },
    { name: 'A'.repeat(81) },
    null,
  ]) {
    expect((await save(data)).status).toBe(400)
  }
  expect(mocks.query).not.toHaveBeenCalled()
})
it('uses the saved name on the next visit, with an account name fallback', async () => {
  mocks.query.mockResolvedValueOnce({ rows: [{ display_name: 'Lúcia' }] }).mockResolvedValueOnce({ rows: [] })
  expect((await staffProfile({ id: 'me', isViewer: true, name: 'Alice' }))?.name).toBe('Lúcia')
  expect((await staffProfile({ id: 'someone', isOperator: true, name: 'Bob' }))?.name).toBe('Bob')
  expect(await staffProfile({ id: 'nobody' })).toBeUndefined()
})
it('keeps local edits separate by account, including after reopening the profile', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  const dir = await mkdtemp(path.join(os.tmpdir(), 'profile-test-'))
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir)
  try {
    expect((await save({ name: 'Gustavo Test' })).status).toBe(200)
    expect((await staffProfile({ id: 'me', isScouter: true }))?.name).toBe('Gustavo Test')
    expect((await staffProfile({ id: 'other', isViewer: true, name: 'Pat' }))?.name).toBe('Pat')
    expect(mocks.query).not.toHaveBeenCalled()
  } finally {
    cwd.mockRestore()
    await rm(dir, { recursive: true, force: true })
  }
})
