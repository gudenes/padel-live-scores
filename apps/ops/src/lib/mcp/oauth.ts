import { currentIdentity, table, type Channel, issuer, resource, scope } from './channel'
import { createHash, randomBytes } from 'node:crypto'
import { pgPool } from '../db'
import { hashToken } from './access'
export const MCP_ORIGIN = 'https://admin.padelnachos.com'
export const MCP_RESOURCE = MCP_ORIGIN + '/api/mcp'
export const MCP_SCOPE = 'sports:read'
export const oauthMetadata = {
  issuer: MCP_ORIGIN,
  authorization_response_iss_parameter_supported: true,
  authorization_endpoint: MCP_ORIGIN + '/mcp/authorize',
  token_endpoint: MCP_ORIGIN + '/api/mcp/oauth/token',
  registration_endpoint: MCP_ORIGIN + '/api/mcp/oauth/register',
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  token_endpoint_auth_methods_supported: ['none'],
  code_challenge_methods_supported: ['S256'],
  scopes_supported: [MCP_SCOPE],
}
export const resourceMetadata = {
  resource: MCP_RESOURCE,
  authorization_servers: [MCP_ORIGIN],
  scopes_supported: [MCP_SCOPE],
  bearer_methods_supported: ['header'],
  resource_name: 'Padel Nachos sports data',
}
export const chatgptMetadata = {
  ...oauthMetadata,
  issuer,
  authorization_endpoint: issuer + '/authorize',
  token_endpoint: resource + '/token',
  registration_endpoint: resource + '/register',
  scopes_supported: [scope],
}
export const chatgptResource = {
  ...resourceMetadata,
  resource,
  authorization_servers: [issuer],
  scopes_supported: [scope],
  resource_name: 'Padel Labs',
}
const isChatGPT = (uri: string) => ['chatgpt.com', 'chat.openai.com'].includes(new URL(uri).hostname)
export class OAuthError extends Error {
  constructor(
    public error: string,
    message: string,
  ) {
    super(message)
  }
}
const fail = (message: string): never => {
  throw new OAuthError('invalid_request', message)
}
export function validRedirect(value: string) {
  try {
    const u = new URL(value)
    const callback = ['claude.ai', 'claude.com'].includes(u.hostname)
      ? u.pathname === '/api/mcp/auth_callback'
      : ['chatgpt.com', 'chat.openai.com'].includes(u.hostname) &&
        (/^\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(u.pathname) ||
          ['/connector_platform_oauth_redirect', '/connector_platform/oauth/callback'].includes(u.pathname))
    return (
      !!callback &&
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.hash &&
      !u.search &&
      (!u.port || u.port === '443') &&
      value.length < 2048
    )
  } catch {
    return false
  }
}
export async function registerClient(body: unknown, channel: Channel = 'sports') {
  if (!body || typeof body !== 'object') fail('Client metadata required.')
  const data = body as Record<string, unknown>,
    uris = data.redirect_uris
  if (
    !Array.isArray(uris) ||
    !uris.length ||
    uris.length > 5 ||
    !uris.every((u) => typeof u === 'string' && validRedirect(u))
  )
    fail('Only HTTPS Claude and ChatGPT callback URLs are supported.')
  if (data.token_endpoint_auth_method && data.token_endpoint_auth_method !== 'none')
    fail('Public clients with PKCE use token_endpoint_auth_method none.')
  const redirectUris = [...new Set(uris as string[])].sort()
  if (channel === 'chatgpt' && !redirectUris.every(isChatGPT)) fail('Use a ChatGPT callback.')
  const clientId = 'pn_client_' + hashToken(JSON.stringify(redirectUris)).slice(0, 40)
  const name = redirectUris.every((u) => new URL(u).hostname.startsWith('claude.')) ? 'Claude' : 'ChatGPT'
  await pgPool().query(
    `INSERT INTO ${table(channel)}oauth_clients(id,name,redirect_uris) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING`,
    [clientId, name, redirectUris],
  )
  return {
    client_id: clientId,
    client_name: name,
    redirect_uris: redirectUris,
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  }
}
export async function validateAuthorization(params: URLSearchParams, channel: Channel = 'sports') {
  for (const key of new Set(params.keys()))
    if (params.getAll(key).length !== 1) fail('Duplicate authorization parameter.')
  const clientId = params.get('client_id') ?? '',
    redirectUri = params.get('redirect_uri') ?? '',
    challenge = params.get('code_challenge') ?? '',
    state = params.get('state') ?? ''
  if (
    params.get('response_type') !== 'code' ||
    params.get('code_challenge_method') !== 'S256' ||
    !/^[-\w]{43}$/.test(challenge) ||
    state.length > 2048
  )
    fail('Authorization code and S256 PKCE are required.')
  if (params.get('resource') && params.get('resource') !== (channel === 'chatgpt' ? resource : MCP_RESOURCE))
    fail('Invalid resource.')
  if (params.get('scope') && params.get('scope') !== (channel === 'chatgpt' ? scope : MCP_SCOPE))
    fail('Invalid scope.')
  const result = await pgPool().query(
    `SELECT name,redirect_uris FROM ${table(channel)}oauth_clients WHERE id=$1`,
    [clientId],
  )
  if (
    !validRedirect(redirectUri) ||
    (channel === 'chatgpt' && !isChatGPT(redirectUri)) ||
    !result.rows[0]?.redirect_uris.includes(redirectUri)
  )
    fail('Unregistered client or redirect URI.')
  return { clientId, redirectUri, challenge, state, clientName: result.rows[0].name as string }
}
export async function bindMcpGrant(userId: string, verifiedEmail?: string, channel: Channel = 'sports') {
  try {
    await pgPool().query(
      `UPDATE ${table(channel)}grants g SET user_id=u.id FROM public.users u
  WHERE u.id=$1 AND lower(trim(u.email))=g.email AND (u."emailVerified" IS NOT NULL OR lower(trim(u.email))=$2)
   AND (SELECT count(*) FROM public.users other WHERE lower(trim(other.email))=g.email)=1
   AND g.user_id IS NULL AND g.revoked_at IS NULL AND g.expires_at>now()`,
      [userId, verifiedEmail?.trim().toLowerCase() ?? null],
    )
  } catch (error) {
    if (!['42P01', '42703'].includes((error as { code?: string }).code ?? '')) throw error
  }
}
export async function userGrant(userId: string, channel: Channel = 'sports') {
  return (
    await pgPool().query(
      `SELECT id,email,token_hash,expires_at FROM ${table(channel)}grants WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()${currentIdentity(channel)}`,
      [userId],
    )
  ).rows[0] as { id: string; email: string; token_hash: string; expires_at: Date } | undefined
}
export async function authorizeUser(userId: string, params: URLSearchParams, channel: Channel = 'sports') {
  const request = await validateAuthorization(params, channel),
    grant = await userGrant(userId, channel)
  if (!grant)
    throw new OAuthError('access_denied', 'An active invitation for your verified account is required.')
  const code = randomBytes(32).toString('base64url')
  await pgPool().query(
    `INSERT INTO ${table(channel)}oauth_codes(code_hash,client_id,grant_id,grant_token_hash,redirect_uri,challenge) VALUES($1,$2,$3,$4,$5,$6)`,
    [hashToken(code), request.clientId, grant.id, grant.token_hash, request.redirectUri, request.challenge],
  )
  const target = new URL(request.redirectUri)
  target.searchParams.set('code', code)
  target.searchParams.set('iss', channel === 'chatgpt' ? issuer : MCP_ORIGIN)
  if (request.state) target.searchParams.set('state', request.state)
  return target.toString()
}
export async function exchangeToken(params: URLSearchParams, channel: Channel = 'sports') {
  for (const key of new Set(params.keys()))
    if (params.getAll(key).length !== 1) fail('Duplicate token parameter.')
  if (params.get('resource') && params.get('resource') !== (channel === 'chatgpt' ? resource : MCP_RESOURCE))
    fail('Invalid resource.')
  if (params.get('scope') && params.get('scope') !== (channel === 'chatgpt' ? scope : MCP_SCOPE))
    fail('Invalid scope.')
  const clientId = params.get('client_id') ?? '',
    type = params.get('grant_type')
  const db = await pgPool().connect()
  try {
    await db.query('BEGIN')
    let record: { grant_id: string; grant_token_hash: string } | undefined
    if (type === 'authorization_code') {
      const verifier = params.get('code_verifier') ?? ''
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) fail('A valid PKCE verifier is required.')
      const challenge = createHash('sha256').update(verifier).digest('base64url')
      const result = await db.query(
        `DELETE FROM ${table(channel)}oauth_codes WHERE code_hash=$1 AND client_id=$2 AND redirect_uri=$3 AND challenge=$4 AND expires_at>now() RETURNING grant_id,grant_token_hash`,
        [hashToken(params.get('code') ?? ''), clientId, params.get('redirect_uri') ?? '', challenge],
      )
      record = result.rows[0]
    } else if (type === 'refresh_token') {
      const result = await db.query(
        `DELETE FROM ${table(channel)}oauth_tokens WHERE refresh_hash=$1 AND client_id=$2 AND refresh_expires_at>now() RETURNING grant_id,grant_token_hash`,
        [hashToken(params.get('refresh_token') ?? ''), clientId],
      )
      record = result.rows[0]
    } else throw new OAuthError('unsupported_grant_type', 'Unsupported grant type.')
    if (!record) throw new OAuthError('invalid_grant', 'Code or refresh token is invalid, used, or expired.')
    const grant = await db.query(
      `SELECT 1 FROM ${table(channel)}grants WHERE id=$1 AND token_hash=$2 AND revoked_at IS NULL AND expires_at>now()${currentIdentity(channel)}`,
      [record.grant_id, record.grant_token_hash],
    )
    if (!grant.rowCount) throw new OAuthError('invalid_grant', 'Access has expired or been revoked.')
    const access = 'pn_oauth_' + randomBytes(32).toString('base64url'),
      refresh = 'pn_refresh_' + randomBytes(32).toString('base64url')
    await db.query(
      `INSERT INTO ${table(channel)}oauth_tokens(access_hash,refresh_hash,client_id,grant_id,grant_token_hash) VALUES($1,$2,$3,$4,$5)`,
      [hashToken(access), hashToken(refresh), clientId, record.grant_id, record.grant_token_hash],
    )
    await db.query(`INSERT INTO ${table(channel)}audit(grant_id,action) VALUES($1,$2)`, [
      record.grant_id,
      'oauth.' + type,
    ])
    await db.query('COMMIT')
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: refresh,
      scope: channel === 'chatgpt' ? scope : MCP_SCOPE,
    }
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    db.release()
  }
}
