import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GET, POST } from './route'
import { GET as inviter } from '../../inviter/route'
import { assignCodeSql, inviterSql, optInSql, summarySql } from '@/lib/account-queries'
import { accountSummary } from '@/lib/account-summary'

const api = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn() }))
vi.mock('@/auth', () => ({ auth: api.auth, authPool: { query: api.query } }))

const origin = 'https://padelnachos.com'
function request(account = 'owner', action?: string, sender = origin) {
  return new Request(origin + '/api/me/summary?userId=other', {
    method: action ? 'POST' : 'GET',
    headers: {'Content-Type':'application/json', 'X-Account-Id':account, Origin:sender},
    body: action ? JSON.stringify({ action, userId:'other', feature_key:'other' }) : undefined,
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  api.auth.mockResolvedValue({ user: { id:'owner' } })
  api.query.mockResolvedValue({ rows:[{ id:'owner' }] })
})
afterEach(() => { vi.unstubAllGlobals() })

it('rejects signed-out reads and writes even with an account header', async () => {
  api.auth.mockResolvedValue(null)
  expect((await GET(request())).status).toBe(401)
  expect((await POST(request('owner','ensure-referral'))).status).toBe(401)
  expect(api.query).not.toHaveBeenCalled()
})

it('rejects stale tabs, unknown actions and cross-origin updates before querying', async () => {
  expect((await GET(request('other'))).status).toBe(409)
  expect((await POST(request('other','notify-genius'))).status).toBe(409)
  expect((await POST(request('owner','other'))).status).toBe(400)
  expect((await POST(request('owner','notify-genius','https://other.invalid'))).status).toBe(403)
  expect(api.query).not.toHaveBeenCalled()
})

it('uses only the session identity and disables shared caches', async () => {
  const response = await GET(request())
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(api.query).toHaveBeenCalledWith(summarySql,['owner'])
  expect(await response.json()).toEqual({id:'owner'})
  await POST(request('owner','notify-genius'))
  expect(api.query).toHaveBeenCalledWith(optInSql,['owner'])
})

it('retries a unique collision and returns the persisted code, never the candidate', async () => {
  api.query.mockRejectedValueOnce({code:'23505'}).mockResolvedValueOnce({rowCount:0})
    .mockResolvedValueOnce({rows:[{id:'owner',referralCode:'WINNER'}]})
  const response = await POST(request('owner','ensure-referral'))
  expect(api.query).toHaveBeenCalledWith(assignCodeSql,['owner',expect.stringMatching(/^[A-Z0-9]{6}$/)])
  expect(api.query).toHaveBeenLastCalledWith(summarySql,['owner'])
  expect((await response.json()).referralCode).toBe('WINNER')
})

it('limits public invite previews to name and avatar and skips malformed codes', async () => {
  api.auth.mockResolvedValue(null)
  expect(await (await inviter(new Request(origin + '/api/inviter?code=bad'))).json()).toBe(null)
  expect(api.query).not.toHaveBeenCalled()
  api.query.mockResolvedValue({ rows:[{id:'private',display_name:'Test',avatar_url:null,plan:'private'}] })
  const response = await inviter(new Request(origin + '/api/inviter?code=abc123'))
  expect(api.query).toHaveBeenCalledWith(inviterSql,['ABC123',null])
  expect(await response.json()).toEqual({display_name:'Test',avatar_url:null})
})

it('shares only in-flight same-user reads and rejects mismatched responses', async () => {
  const get = vi.fn(async () => Response.json({id:'owner'}))
  vi.stubGlobal('fetch',get)
  const a = accountSummary('owner')
  const b = accountSummary('owner')
  expect(a).toBe(b)
  await expect(accountSummary('other')).rejects.toThrow('Account changed')
  await Promise.all([a,b])
  await accountSummary('owner')
  expect(get).toHaveBeenCalledTimes(3)
})
