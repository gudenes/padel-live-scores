// apps/ops/src/lib/db.ts
// Pg pool against the shared Supabase Postgres.
// Lazy singleton — the Pool is only constructed on first call so module
// imports don't trigger side effects (matters for tests).

import { Pool } from 'pg'

function parseDbUrl(url: string) {
  if (!url) {
    // DATABASE_URL not set (e.g. during next build static analysis). Return
    // placeholder values — the pool won't connect until a request hits it.
    return { host: 'localhost', port: 5432, database: 'postgres', user: 'postgres', password: '' }
  }
  const u = new URL(url)
  return {
    host: u.hostname,
    port: parseInt(u.port || '5432', 10),
    database: u.pathname.slice(1) || 'postgres',
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
  }
}

// Instrumentation, route handlers and pages can load separate module copies.
// Share the pool across those bundles and across development reloads.
const runtime = globalThis as typeof globalThis & { padelOpsDbPool?: Pool }

export function pgPool(): Pool {
  if (runtime.padelOpsDbPool) return runtime.padelOpsDbPool
  const pool = new Pool({
    ...parseDbUrl(process.env.DATABASE_URL ?? ''),
    // Leave room for the previous replica, workers and other database users.
    max: Math.max(1, Math.min(10, Number.parseInt(process.env.ADMIN_DB_POOL_MAX ?? '3', 10) || 3)),
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 5000,
    ssl: { rejectUnauthorized: false },
  })
  // pg evicts broken idle clients. Don't let an idle disconnect kill the process.
  pool.on('error', () => console.warn('Admin database idle connection dropped.'))
  runtime.padelOpsDbPool = pool
  return pool
}
