import { auth } from '@/lib/auth'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
import { canViewReports } from '@/lib/scouting-permissions'
import { displayName } from '@/lib/staff-display-name'
import { saveDisplayName } from '@/lib/staff-profile'

const reply = (data: { error: string } | { name: string }, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(request: Request) {
  if (!hasAdminRequestOrigin(request)) return reply({ error: 'Invalid origin.' }, 403)
  const user = (await auth())?.user
  if (!user?.id || !canViewReports(user)) return reply({ error: 'Sign in with staff access.' }, 403)
  if (request.headers.get('x-profile-account') !== user.id)
    return reply({ error: 'Account changed. Refresh this page.' }, 409)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return reply({ error: 'Expected JSON.' }, 415)
  const body = await request.json().catch(() => null)
  const name = displayName(body?.name)
  if (!name || Object.keys(body).length !== 1)
    return reply({ error: 'Enter a display name of up to 80 characters.' }, 400)
  try {
    await saveDisplayName(user.id, name)
    return reply({ name })
  } catch {
    return reply({ error: 'Could not save your name. Please try again.' }, 503)
  }
}
