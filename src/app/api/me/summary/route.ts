import { randomInt } from 'node:crypto'
import { auth, authPool } from '@/auth'
import { assignCodeSql, optInSql, summarySql } from '@/lib/account-queries'
import { isTrustedPlayWrite } from '@/lib/play-write-origin'

function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function ensureCode(userId: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
    try {
      await authPool.query(assignCodeSql, [userId, code])
      return
    } catch (error) {
      if ((error as {code?: string}).code !== '23505' || attempt === 2) throw error
    }
  }
}

async function handle(request: Request, write: boolean) {
  const userId = (await auth())?.user?.id
  if (!userId) return reply({ error: 'Sign in required' }, 401)
  // The header only detects a stale tab. Identity always comes from the session.
  if (request.headers.get('X-Account-Id') !== userId) return reply({ error: 'Account changed' }, 409)
  try {
    if (write) {
      const body = await request.json().catch(() => null)
      if (body?.action === 'ensure-referral') await ensureCode(userId)
      else if (body?.action === 'notify-genius') await authPool.query(optInSql, [userId])
      else return reply({ error: 'Unknown action' }, 400)
    }
    const { rows } = await authPool.query(summarySql, [userId])
    return rows[0] ? reply(rows[0]) : reply({ error: 'Profile unavailable' }, 404)
  } catch (error) {
    console.error('[me/summary] database failure', (error as {code?: string}).code)
    return reply({ error: 'Account unavailable' }, 503)
  }
}

export function GET(request: Request) {
  return handle(request, false)
}

export function POST(request: Request) {
  if (!isTrustedPlayWrite(request)) return reply({ error: 'Forbidden' }, 403)
  return handle(request, true)
}
