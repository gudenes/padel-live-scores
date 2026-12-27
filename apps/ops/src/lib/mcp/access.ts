import { currentIdentity, type Channel, table } from './channel'
import { createHash, randomBytes } from 'node:crypto'
import { pgPool } from '../db'

export type McpGrant = { id: string; tokenHash: string; oauthAccessHash?: string; channel?: Channel }
export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}
export function newToken() {
  return `pn_mcp_${randomBytes(32).toString('base64url')}`
}
export class McpAccessError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}
/** Atomic, cross-instance quota check; no session cache can outlive revocation. */
export async function authenticateMcp(request: Request, channel: Channel = 'sports') {
  const token = request.headers
    .get('authorization')
    ?.match(/^Bearer (pn_(?:mcp|oauth)_[A-Za-z0-9_-]{43})$/i)?.[1]
  if (!token || (channel === 'chatgpt' && !token.startsWith('pn_oauth_')))
    throw new McpAccessError('A valid MCP access token is required.', 401)
  const db = pgPool()
  let grantHash = hashToken(token)
  const oauthAccessHash = token.startsWith('pn_oauth_') ? grantHash : undefined
  if (oauthAccessHash) {
    const oauth = await db.query(
      `SELECT grant_token_hash FROM ${table(channel)}oauth_tokens WHERE access_hash=$1 AND access_expires_at>now()`,
      [oauthAccessHash],
    )
    if (!oauth.rows[0]) throw new McpAccessError('Access token is expired or invalid.', 401)
    grantHash = oauth.rows[0].grant_token_hash
  }
  const result = await db.query(
    `UPDATE ${table(channel)}grants SET
  last_used_at=now(),
  window_requests=CASE WHEN window_started_at <= now()-interval '1 minute' THEN 1 ELSE window_requests+1 END,
  window_started_at=CASE WHEN window_started_at <= now()-interval '1 minute' THEN now() ELSE window_started_at END
  WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now()${currentIdentity(channel)}
   AND (window_started_at<=now()-interval '1 minute' OR window_requests<60)
  RETURNING id`,
    [grantHash],
  )
  if (result.rows[0])
    return {
      ...(channel === 'chatgpt' ? { channel } : {}),
      id: result.rows[0].id as string,
      tokenHash: grantHash,
      ...(oauthAccessHash ? { oauthAccessHash } : {}),
    }
  const active = await db.query(
    `SELECT 1 FROM ${table(channel)}grants WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now()${currentIdentity(channel)}`,
    [grantHash],
  )
  throw new McpAccessError(
    active.rowCount ? 'Request limit reached. Retry in one minute.' : 'Access is expired or revoked.',
    active.rowCount ? 429 : 401,
  )
}
export async function assertActiveGrant(grant: McpGrant) {
  const channel = grant.channel ?? 'sports'
  const result = await pgPool().query(
    `SELECT 1 FROM ${table(channel)}grants WHERE id=$1 AND token_hash=$2 AND revoked_at IS NULL AND expires_at>now()${currentIdentity(channel)}`,
    [grant.id, grant.tokenHash],
  )
  if (!result.rowCount) throw new McpAccessError('Access is expired or revoked.', 401)
  if (grant.oauthAccessHash) {
    const token = await pgPool().query(
      `SELECT 1 FROM ${table(channel)}oauth_tokens WHERE access_hash=$1 AND grant_id=$2 AND grant_token_hash=$3 AND access_expires_at>now()`,
      [grant.oauthAccessHash, grant.id, grant.tokenHash],
    )
    if (!token.rowCount) throw new McpAccessError('Access token is expired or invalid.', 401)
  }
}
export async function auditMcp(id: string, action: string, channel: Channel = 'sports') {
  await pgPool().query(`INSERT INTO ${table(channel)}audit(grant_id,action) VALUES($1,$2)`, [id, action])
}
