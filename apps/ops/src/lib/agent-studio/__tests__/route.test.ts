import { expect, vi, it } from 'vitest'
import { POST } from '@/app/api/internal/agent-studio/route'
import { defaults } from '../store'
const login = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth', () => ({ auth: login }))
const post = (input: unknown, origin = 'http://localhost:3004') =>
  POST(
    new Request('http://localhost:3004/api/internal/agent-studio', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  )
it('enforces operator, origin, size, strict input and run limits', async () => {
  login.mockResolvedValue({ user: { id: 'viewer', isOperator: false } })
  expect((await post({})).status).toBe(403)
  login.mockResolvedValue({ user: { id: 'op', isOperator: true } })
  expect((await post({}, 'https://unknown.example')).status).toBe(403)
  expect((await post('x'.repeat(1024 * 1024))).status).toBe(413)
  expect((await post({ action: 'memory', profile: 'hub', content: 'test', operator: 'other' })).status).toBe(
    400,
  )
  const req = {
    action: 'run',
    profile: 'admin',
    question: 'blocked',
    context: '',
    history: [],
    settings: { ...defaults('admin'), recall: false, blocked: 'blocked' },
  }
  for (let i = 0; i < 12; i++) {
    const res = await post(req)
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(await res.json()).toMatchObject({ blocked: true })
  }
  expect((await post(req)).status).toBe(429)
})
