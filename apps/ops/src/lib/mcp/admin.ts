import { table, type Channel } from '@/lib/mcp/channel'
import { auth } from '@/lib/auth'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
import { pgPool } from '@/lib/db'
import { newToken, hashToken } from '@/lib/mcp/access'
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
export async function getAccess(channel: Channel) {
  const user = (await auth())?.user
  if (!user?.isOperator) return json({ error: 'Administrator access required.' }, user ? 403 : 401)
  try {
    const grants = await pgPool().query(
      `SELECT id,email,${channel === 'sports' ? 'token_prefix,' : ''}created_at,expires_at,revoked_at,last_used_at FROM ${table(channel)}grants ORDER BY created_at DESC`,
    )
    return json({
      grants: grants.rows,
      configured:
        channel === 'chatgpt' ? !!process.env.CHATGPT_MCP_DATABASE_URL : !!process.env.MCP_DATABASE_URL,
    })
  } catch {
    return json(
      { error: 'MCP access is not ready. Apply the relevant MCP migration before using these controls.' },
      503,
    )
  }
}
export async function changeAccess(request: Request, channel: Channel) {
  const user = (await auth())?.user
  if (!user?.isOperator) return json({ error: 'Administrator access required.' }, user ? 403 : 401)
  if (!hasAdminRequestOrigin(request)) return json({ error: 'Invalid origin.' }, 403)
  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }
  if (
    (channel === 'chatgpt' && body?.action === 'rotate') ||
    !body ||
    !['grant', 'rotate', 'revoke'].includes(body.action)
  )
    return json({ error: 'Choose grant, rotate or revoke.' }, 400)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return json({ error: 'Enter a valid email.' }, 400)
  const client = await pgPool().connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(728491031)')
    const actor = await client.query(
      `SELECT 1 FROM public.operators WHERE user_id=$1 UNION ALL SELECT 1 FROM public.scouting_staff_grants WHERE user_id=$1 AND role='admin' AND status='active'`,
      [user.id],
    )
    if (!actor.rowCount) {
      await client.query('ROLLBACK')
      return json({ error: 'Administrator access required.' }, 403)
    }
    const existing = await client.query(
      `SELECT id,revoked_at,expires_at FROM ${table(channel)}grants WHERE email=$1 FOR UPDATE`,
      [email],
    )
    const previous = existing.rows[0]
    let id: string, token: string | undefined
    if (body.action === 'revoke') {
      if (!previous) {
        await client.query('ROLLBACK')
        return json({ error: 'Access grant not found.' }, 404)
      }
      id = previous.id
      await client.query(
        `UPDATE ${table(channel)}grants SET revoked_at=coalesce(revoked_at,now()) WHERE id=$1`,
        [id],
      )
    } else {
      if (body.action === 'rotate' && !previous) {
        await client.query('ROLLBACK')
        return json({ error: 'Access grant not found.' }, 404)
      }
      if (
        body.action === 'grant' &&
        previous &&
        !previous.revoked_at &&
        new Date(previous.expires_at) > new Date()
      ) {
        await client.query('ROLLBACK')
        return json({ error: 'This person already has access. Revoke access first to replace it.' }, 409)
      }
      token = newToken()
      const result = await client.query(
        `INSERT INTO ${table(channel)}grants(email,token_hash,token_prefix,created_by) VALUES($1,$2,$3,$4)
    ON CONFLICT(email) DO UPDATE SET token_hash=excluded.token_hash,token_prefix=excluded.token_prefix,created_by=excluded.created_by,
     ${channel === 'chatgpt' ? 'user_id=NULL,' : ''}created_at=now(),expires_at=now()+interval '90 days',revoked_at=NULL,last_used_at=NULL,window_requests=0,window_started_at=now() RETURNING id`,
        [email, hashToken(token), token.slice(0, 15), user.id],
      )
      id = result.rows[0].id
    }
    await client.query(`INSERT INTO ${table(channel)}audit(grant_id,actor_user_id,action) VALUES($1,$2,$3)`, [
      id,
      user.id,
      `access.${body.action}`,
    ])
    await client.query('COMMIT')
    return json(channel === 'chatgpt' ? { ok: true } : { ok: true, token })
  } catch {
    await client.query('ROLLBACK').catch(() => {})
    return json({ error: 'Access could not be updated. Please retry.' }, 503)
  } finally {
    client.release()
  }
}
