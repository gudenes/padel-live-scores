import { isUserOperator } from './operators'
import { pgPool } from './db'

export type StaffRole = 'viewer' | 'scouter' | 'admin'
export async function staffRole(userId: string): Promise<StaffRole | null> {
  try {
    const result = await pgPool().query("select role from public.scouting_staff_grants where user_id=$1 and status='active'", [userId])
    return result.rows[0]?.role ?? null
  } catch (error) {
    // An additive rollout must not lock out existing administrators.
    if ((error as {code?:string}).code === '42P01') return null
    throw error
  }
}

export async function bindScoutingGrant(userId: string, verifiedByProvider = false) {
  try {
    // UUID comes from the authenticated identity. Never accept an email from the client.
    await pgPool().query(`update public.scouting_staff_grants g set user_id=u.id, updated_at=now()
      from public.users u where u.id=$1 and lower(trim(u.email))=g.email
      and (select count(*) from public.users other where lower(trim(other.email))=g.email)=1
      and (u."emailVerified" is not null or $2::boolean) and g.user_id is null and g.status='active'`, [userId, verifiedByProvider])
  } catch (error) {
    if ((error as {code?:string}).code !== '42P01') throw error
  }
}

export async function isUserScouter(userId: string) { return (await staffRole(userId)) === 'scouter' }

// Resolve both sources in a single trip. Operators retain precedence even
// when their account also has a limited scouting grant.
export async function sessionRole(userId: string): Promise<StaffRole | null> {
  try {
    const {rows} = await pgPool().query(
      `select case when exists(select 1 from public.operators where user_id=$1)
         then 'admin' else (select role::text from public.scouting_staff_grants
           where user_id=$1 and status='active' limit 1) end as role`, [userId])
    return rows[0]?.role ?? null
  } catch (error) {
    if ((error as {code?:string}).code !== '42P01') throw error
    // An older schema may not have the grants table yet.
    return await isUserOperator(userId) ? 'admin' : null
  }
}
