import {createHash, randomBytes} from 'node:crypto'
import {pgPool} from '../db'

export type McpGrant={id:string;tokenHash:string}
export function hashToken(token:string){return createHash('sha256').update(token).digest('hex')}
export function newToken(){return `pn_mcp_${randomBytes(32).toString('base64url')}`}
export class McpAccessError extends Error {
 constructor(message:string, public status:number){super(message)}
}
/** Atomic, cross-instance quota check; no session cache can outlive revocation. */
export async function authenticateMcp(request:Request){
 const token=request.headers.get('authorization')?.match(/^Bearer (pn_mcp_[A-Za-z0-9_-]{43})$/i)?.[1]
 if(!token)throw new McpAccessError('A valid MCP access token is required.',401)
 const db=pgPool()
 const result=await db.query(`UPDATE public.sports_mcp_grants SET
  last_used_at=now(),
  window_requests=CASE WHEN window_started_at <= now()-interval '1 minute' THEN 1 ELSE window_requests+1 END,
  window_started_at=CASE WHEN window_started_at <= now()-interval '1 minute' THEN now() ELSE window_started_at END
  WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now()
   AND (window_started_at<=now()-interval '1 minute' OR window_requests<60)
  RETURNING id`,[hashToken(token)])
 if(result.rows[0])return {id:result.rows[0].id as string,tokenHash:hashToken(token)}
 const active=await db.query('SELECT 1 FROM public.sports_mcp_grants WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now()',[hashToken(token)])
 throw new McpAccessError(active.rowCount?'Request limit reached. Retry in one minute.':'Access is expired or revoked.',active.rowCount?429:401)
}
export async function assertActiveGrant(grant:McpGrant){
 const result=await pgPool().query('SELECT 1 FROM public.sports_mcp_grants WHERE id=$1 AND token_hash=$2 AND revoked_at IS NULL AND expires_at>now()',[grant.id,grant.tokenHash])
 if(!result.rowCount)throw new McpAccessError('Access is expired or revoked.',401)
}
export async function auditMcp(id:string,action:string){
 await pgPool().query('INSERT INTO public.sports_mcp_audit(grant_id,action) VALUES($1,$2)',[id,action])
}
