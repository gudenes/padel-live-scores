import type { Account, Profile } from 'next-auth'
import { pgPool } from './db'

// Auth.js calls signIn after validating Google's OIDC response, before its
// account lookup for session creation. Never take identity from a request body.
type Login = {
  account?: Account | null
  profile?: Profile
  hasSessionCookie: boolean
}

export async function approveScoutGoogleSignIn({account, profile, hasSessionCookie}: Login): Promise<boolean> {
  if (account?.provider !== 'google' || account.type !== 'oidc') return true
  const email = typeof profile?.email === 'string' ? profile.email.toLowerCase() : ''
  if (!/^[a-z0-9.]+@gmail\.com$/.test(email)) return true

  // Keep the normal provider flow for every account without a pending approval.
  const pool = pgPool()
  const pending = await pool.query(
    'select 1 from public.scout_google_link_approvals where email=$1 and used_at is null and expires_at>now()',
    [email],
  )
  if (!pending.rows.length) return true
  if (hasSessionCookie || profile?.iss !== 'https://accounts.google.com' ||
      profile.email_verified !== true || typeof profile.sub !== 'string' ||
      !profile.sub.trim() || profile.sub !== account.providerAccountId) return false

  const db = await pool.connect()
  try {
    await db.query('begin')
    // Serialize with Team access, then recheck the exact approval and grant.
    await db.query('select pg_advisory_xact_lock(728491031)')
    const {rows} = await db.query<{user_id:string}>(`
      select a.user_id from public.scout_google_link_approvals a
      join public.users u on u.id=a.user_id and u.email=a.email
      join public.scouting_staff_grants g on g.user_id=u.id and g.email=a.email
      join public.operators o on o.user_id=a.approved_by
      where a.email=$1 and a.used_at is null and a.expires_at>clock_timestamp()
        and g.updated_at=a.grant_updated_at and g.status='active' and g.role='scouter'
        and not exists (select 1 from public.operators where user_id=u.id)
        and not exists (select 1 from public.users other where lower(trim(other.email))=a.email and other.id<>u.id)
        and not exists (select 1 from public.accounts where "userId"=u.id and provider='google')
      for update of a, u, g`, [email])
    if (rows.length !== 1) {
      await db.query('rollback')
      return false
    }
    const id = rows[0].user_id
    // Store only the stable OIDC identifier. Never move an existing provider
    // identity to another user or persist Google bearer tokens for this link.
    const linked = await db.query(`
      insert into public.accounts ("userId",type,provider,"providerAccountId")
      values ($1,'oidc','google',$2)
      on conflict (provider,"providerAccountId") do nothing returning id`, [id,profile.sub])
    if (!linked.rows.length) {
      await db.query('rollback')
      return false
    }
    await db.query('update public.scout_google_link_approvals set used_at=clock_timestamp() where user_id=$1',[id])
    await db.query(`insert into public.scouting_access_audit(actor_user_id,action,target) values ($1,'google.linked',$2)`,[id,email])
    await db.query('commit')
    return true
  } catch (error) {
    await db.query('rollback')
    throw error
  } finally {
    db.release()
  }
}
