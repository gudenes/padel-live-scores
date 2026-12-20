import { auth, authPool } from '@/auth'
import { inviterSql } from '@/lib/account-queries'

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? ''
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!/^[a-z0-9]{6}$/i.test(code)) return Response.json(null, { headers })
  const viewer = (await auth())?.user?.id ?? null
  const { rows } = await authPool.query(inviterSql, [code.toUpperCase(), viewer])
  const inviter = rows[0]
  return Response.json(inviter ? {
    display_name: inviter.display_name,
    avatar_url: inviter.avatar_url,
  } : null, { headers })
}
