import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const fake = vi.hoisted(() => ({
  auth: vi.fn(),
  signIn: vi.fn(),
  bind: vi.fn(),
  grant: vi.fn(),
  linked: vi.fn(),
  validate: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: fake.auth, signIn: fake.signIn, signOut: vi.fn() }))
vi.mock('../oauth', () => ({
  bindMcpGrant: fake.bind,
  userGrant: fake.grant,
  validateAuthorization: fake.validate,
  authorizeUser: vi.fn(),
  OAuthError: class extends Error {},
}))
vi.mock('../account', () => ({ connected: fake.linked, disconnect: vi.fn() }))
import { Connect } from '../../../app/mcp/chatgpt/Connect'
import { OAuthError } from '../oauth'

beforeEach(() => {
  for (const key of [
    'DATABASE_URL',
    'CHATGPT_MCP_DATABASE_URL',
    'AUTH_GOOGLE_ID',
    'AUTH_GOOGLE_SECRET',
    'AUTH_SECRET',
    'RESEND_API_KEY',
  ])
    vi.stubEnv(key, 'placeholder')
  fake.auth.mockResolvedValue({ user: { id: 'person', email: 'sam@example.test', mcpEmailVerified: true } })
  fake.grant.mockResolvedValue({
    id: 'invite',
    email: 'sam@example.test',
    expires_at: new Date('2027-01-03T00:00:00Z'),
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})
const view = async (authorization?: URLSearchParams) => renderToStaticMarkup(await Connect({ authorization }))
it('offers the real Google and email forms without claiming a connection', async () => {
  fake.auth.mockResolvedValue(null)
  const html = await view()
  expect(html).toContain('Continue with Google')
  expect(html).toContain('Send sign-in link')
  expect(html).toContain('Sign in with a password')
  expect(html).not.toContain('Local preview')
  expect(html).not.toContain('Allow read-only access')
  expect(fake.signIn).not.toHaveBeenCalled()
})
it('blocks mismatched accounts and does not send an unverified email to binding', async () => {
  fake.auth.mockResolvedValue({ user: { id: 'other', email: 'other@example.test', mcpEmailVerified: false } })
  fake.grant.mockResolvedValue(undefined)
  const html = await view(new URLSearchParams({ state: 'opaque' }))
  expect(fake.bind).toHaveBeenCalledWith('other', undefined, 'chatgpt')
  expect(html).toContain('Check your invitation')
  expect(html).not.toContain('Allow read-only access')
})
it('presents consent only on a validated connection request', async () => {
  const params = new URLSearchParams({ state: 'opaque' })
  expect(await view(params)).toContain('Allow read-only access')
  expect(fake.validate).toHaveBeenCalledWith(params, 'chatgpt')
  fake.validate.mockRejectedValue(new OAuthError('invalid_request', 'Invalid request'))
  expect(await view(params)).toContain('Restart this connection')
})
it('shows instructions before authorization and disconnect after exchange', async () => {
  fake.linked.mockResolvedValue(false)
  const html = await view()
  expect(html).toContain('Copy server URL')
  expect(html).not.toContain('ChatGPT connected')
  fake.linked.mockResolvedValue(true)
  const done = await view()
  expect(done).toContain('ChatGPT connected')
  expect(done).toContain('Confirm disconnect')
})

it('replaces manual setup with a verified-domain listing only when enabled and keeps consent separate', async () => {
  vi.stubEnv('CHATGPT_MCP_ACCESS', 'mixed')
  vi.stubEnv('CHATGPT_PLUGIN_LISTING_URL', 'https://foreign.test/unsafe')
  expect(await view()).toContain('Copy server URL')
  vi.stubEnv('CHATGPT_PLUGIN_LISTING_URL', 'https://chatgpt.com/plugins/test-fixture')
  const signedIn = await view()
  expect(signedIn).not.toContain('Copy server URL')
  expect(signedIn).toContain('Open Padel Labs in ChatGPT')
  expect(await view(new URLSearchParams({ state: 'opaque' }))).toContain('Allow read-only access')
  fake.auth.mockResolvedValue(null)
  const signedOut = await view()
  expect(signedOut).not.toContain('Google')
  expect(signedOut).toContain('Ask in ChatGPT')
  vi.stubEnv('CHATGPT_MCP_ACCESS', 'private')
  expect(await view()).toContain('Continue with Google')
})

it('only serves a single configured domain challenge as plain text', async () => {
  const { GET } = await import('../../../app/.well-known/openai-apps-challenge/route')
  const req = new Request('https://admin.padellabs.tech/.well-known/openai-apps-challenge', {
    headers: { host: 'admin.padellabs.tech' },
  })
  vi.stubEnv('PADEL_CHATGPT_DOMAIN_CHALLENGE', '')
  expect(GET(req).status).toBe(404)
  vi.stubEnv('PADEL_CHATGPT_DOMAIN_CHALLENGE', 'a\nb')
  expect(GET(req).status).toBe(404)
  vi.stubEnv('PADEL_CHATGPT_DOMAIN_CHALLENGE', 'test-ownership-token')
  expect(
    GET(new Request('https://admin.padelnachos.com/', { headers: { host: 'admin.padelnachos.com' } })).status,
  ).toBe(404)
  const response = GET(req)
  expect(response.headers.get('content-type')).toContain('text/plain')
  expect(await response.text()).toBe('test-ownership-token')
})
