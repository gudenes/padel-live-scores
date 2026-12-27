import { pgPool } from '../db'
import { hashToken, newToken } from './access'

export async function connected(id: string) {
  const result = await pgPool().query(
    `SELECT 1 FROM public.chatgpt_mcp_grants g
 JOIN public.chatgpt_mcp_oauth_tokens t ON t.grant_id=g.id AND t.grant_token_hash=g.token_hash
 WHERE g.id=$1 AND g.revoked_at IS NULL AND g.expires_at>now() AND t.refresh_expires_at>now() LIMIT 1`,
    [id],
  )
  return !!result.rowCount
}

// Rotate the internal grant version. In-flight codes, access and refresh tokens
// become unusable without cancelling the person's invitation.
export async function disconnect(userId: string, id: string) {
  const token = newToken()
  await pgPool().query(
    `WITH changed AS (
 UPDATE public.chatgpt_mcp_grants SET token_hash=$1,token_prefix=$2
 WHERE user_id=$3 AND id=$4 AND revoked_at IS NULL RETURNING id)
 INSERT INTO public.chatgpt_mcp_audit(grant_id,actor_user_id,action)
 SELECT id,$3,'oauth.disconnect' FROM changed`,
    [hashToken(token), token.slice(0, 15), userId, id],
  )
}
