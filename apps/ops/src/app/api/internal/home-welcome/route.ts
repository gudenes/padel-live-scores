import { auth } from '@/lib/auth'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
import { pgPool } from '@/lib/db'
import { canScout } from '@/lib/scouting-permissions'
import { homeRelease } from '@/app/(scouting)/scouting/home/welcome-release'

const reply = (show: boolean, status = 200) =>
  Response.json({ show }, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(request: Request) {
  if (!hasAdminRequestOrigin(request)) return reply(false, 403)
  const user = (await auth())?.user
  if (!user?.id) return reply(false, 401)
  if (!canScout(user)) return reply(false, 403)
  // Never claim a different user's welcome from a stale tab.
  if (
    request.headers.get('x-home-account') !== user.id ||
    request.headers.get('x-home-release') !== homeRelease
  )
    return reply(false, 409)
  if (process.env.NODE_ENV !== 'production') return reply(false, 404)
  try {
    // Concurrent first visits on different devices have exactly one winner.
    const result = await pgPool().query(
      'insert into public.scouting_home_welcome (user_id, release_key) values ($1,$2) on conflict do nothing',
      [user.id, homeRelease],
    )
    return reply(result.rowCount === 1)
  } catch {
    // An unavailable store must never block Home or trigger repeated pop-ups.
    console.warn('Home welcome could not be checked')
    return reply(false, 503)
  }
}
