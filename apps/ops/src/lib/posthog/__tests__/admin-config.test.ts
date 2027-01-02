import { it, expect, vi } from 'vitest'
import { adminAnalyticsConfig } from '../admin-config'
vi.mock('server-only', () => ({}))
const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  AUTH_SECRET: 'server-signing-key',
  NEXT_PUBLIC_POSTHOG_KEY: 'phc_test',
  POSTHOG_PERSONAL_API_KEY: 'phx_private',
}
const user = { id: 'private-user-207', isOperator: true }
const config = adminAnalyticsConfig(user, env)!
it('uses one stable pseudonym per account across roles and rejects private credentials', () => {
  expect(config.role).toBe('admin')
  expect(config.distinctId).toMatch(/^ops_[0-9a-f]{64}$/)
  expect(adminAnalyticsConfig({ id: user.id, isViewer: true }, env)).toMatchObject({
    role: 'viewer',
    distinctId: config.distinctId,
  })
  const scouter = adminAnalyticsConfig({ id: 'another', isScouter: true }, env)
  expect(scouter?.role).toBe('scouter')
  expect(scouter?.distinctId).not.toBe(config.distinctId)
  expect(JSON.stringify(config)).not.toMatch(/private|signing-key/)
  expect(adminAnalyticsConfig({ id: user.id }, env)).toBeNull()
  expect(adminAnalyticsConfig({ isViewer: true }, env)).toBeNull()
  for (const overrides of [
    { NODE_ENV: 'development' as const },
    { POSTHOG_ADMIN_DISABLED: 'true' },
    { RAILWAY_ENVIRONMENT_NAME: 'staging' },
    { NEXT_PUBLIC_POSTHOG_KEY: '' },
    { POSTHOG_ADMIN_PROJECT_TOKEN: 'phx_bad' },
    { AUTH_SECRET: '' },
  ])
    expect(adminAnalyticsConfig(user, { ...env, ...overrides })).toBeNull()
})
