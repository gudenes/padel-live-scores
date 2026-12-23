import { expect, it, vi } from 'vitest'

it('shares a bounded pool across admin bundles, releases idle clients and handles idle errors', async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://example:example@localhost/test')
  vi.stubEnv('ADMIN_DB_POOL_MAX', '')
  const pool = (await import('../src/lib/db')).pgPool()
  try {
    vi.resetModules()
    const anotherBundle = await import('../src/lib/db')
    expect(anotherBundle.pgPool()).toBe(pool)
    expect(pool.options).toMatchObject({ max: 3, idleTimeoutMillis: 5000 })
    expect(pool.listenerCount('error')).toBeGreaterThan(0)
    expect(pool.totalCount).toBe(0)
  } finally {
    await pool.end()
    Reflect.deleteProperty(globalThis, 'padelOpsDbPool')
    vi.unstubAllEnvs()
  }
})
