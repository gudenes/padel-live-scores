import { beforeAll, afterAll, beforeEach, it, expect, vi } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const state = vi.hoisted(() => ({
  db: null as unknown as PGlite,
  user: null as null | { id: string; isOperator: boolean },
  recheck: true,
}))
vi.mock('@/lib/auth', () => ({ auth: async () => ({ user: state.user }) }))
vi.mock('@/lib/db', () => ({
  pgPool: () => ({
    query: async (sql: string, args?: unknown[]) => {
      const r = await state.db.query(sql, args)
      return { ...r, rowCount: r.rows.length || r.affectedRows }
    },
    connect: async () => ({
      query: async (sql: string, args?: unknown[]) => {
        if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 0 }
        if (sql.includes('SELECT 1 FROM public.operators') && !state.recheck) return { rows: [], rowCount: 0 }
        const r = await state.db.query(sql, args)
        return { ...r, rowCount: r.rows.length || r.affectedRows }
      },
      release: () => {},
    }),
  }),
}))
import { GET, POST } from '../../../app/api/internal/mcp-access/route'
import {
  authorizeUser,
  bindMcpGrant,
  exchangeToken,
  registerClient,
  validateAuthorization,
  validRedirect,
  MCP_RESOURCE,
} from '../oauth'
import { authenticateMcp, assertActiveGrant } from '../access'
import { POST as pilotAdmin, GET as listPilot } from '../../../app/api/internal/chatgpt-access/route'
import { POST as pilotMcp, GET as pilotDiscovery } from '../../../app/api/mcp/chatgpt/route'
import { GET as metadata } from '../../../app/.well-known/oauth-authorization-server/mcp/chatgpt/route'
import { GET as discovery } from '../../../app/.well-known/oauth-protected-resource/api/mcp/chatgpt/route'
import { issuer, resource, scope } from '../channel'
import { connected, disconnect } from '../account'
import { activity } from '../tournaments'
import type { PoolClient } from 'pg'

// Exercise the real transport and the fixed SQL against the isolated fixture.
vi.mock('pg', () => ({
  Pool: class {
    async connect() {
      return {
        query: async (sql: string, args?: unknown[]) => {
          const result = await state.db.query(sql, args)
          if (sql.startsWith('BEGIN ISOLATION')) await state.db.query('SET LOCAL ROLE padel_chatgpt_login')
          return result
        },
        release: () => {},
      }
    }
  },
}))
const actor = '00000000-0000-4000-8000-000000000001'
const migration = readFileSync(
  new URL('../../../../../../supabase/migrations/20261128230000_sports_mcp.sql', import.meta.url),
  'utf8',
)
const request = (action: string, email = 'analyst@example.test', origin = 'https://admin.padelnachos.com') =>
  new Request('https://admin.padelnachos.com/api/internal/mcp-access', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ action, email }),
  })
const tokenRequest = (token: string) =>
  new Request('https://admin.padelnachos.com/api/mcp', { headers: { authorization: `Bearer ${token}` } })
beforeAll(async () => {
  state.db = new PGlite()
  await state.db
    .exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE TABLE users(id uuid PRIMARY KEY,email text,"emailVerified" timestamptz);
 INSERT INTO users(id,email) VALUES('${actor}','analyst@example.test');CREATE TABLE operators(user_id uuid);INSERT INTO operators VALUES('${actor}');
 CREATE TABLE scouting_staff_grants(user_id uuid,role text,status text);`)
  for (const match of migration
    .split('FOREACH relation_name IN ARRAY ARRAY[')[1]
    .split('] LOOP')[0]
    .matchAll(/'([a-z_]+)'/g))
    await state.db.exec(`CREATE TABLE public.${match[1]}(id int);`)
  await state.db.exec(migration)
  await state.db.exec(
    readFileSync(
      new URL('../../../../../../supabase/migrations/20261128231000_sports_mcp_oauth.sql', import.meta.url),
      'utf8',
    ),
  )
}, 30000)
afterAll(async () => state.db.close())
beforeEach(async () => {
  state.user = { id: actor, isOperator: true }
  state.recheck = true
  await state.db.exec(
    'TRUNCATE sports_mcp_grants,sports_mcp_audit,sports_mcp_oauth_codes,sports_mcp_oauth_tokens,sports_mcp_oauth_clients RESTART IDENTITY',
  )
})
it('grants once, lists without secrets, rotates and revokes working credentials', async () => {
  const granted = await POST(request('grant', ' Analyst@Example.Test '))
  expect(granted.status).toBe(200)
  const { token } = await granted.json()
  const oldGrant = await authenticateMcp(tokenRequest(token))
  expect(oldGrant).toBeTruthy()
  const list = await (await GET()).json()
  expect(list.grants[0].email).toBe('analyst@example.test')
  expect(JSON.stringify(list)).not.toContain(token)
  expect(JSON.stringify(list)).not.toContain('token_hash')
  expect((await POST(request('grant'))).status).toBe(409)
  const { token: rotated } = await (await POST(request('rotate'))).json()
  await expect(authenticateMcp(tokenRequest(token))).rejects.toMatchObject({ status: 401 })
  await expect(assertActiveGrant(oldGrant)).rejects.toMatchObject({ status: 401 })
  expect(await authenticateMcp(tokenRequest(rotated))).toBeTruthy()
  expect((await POST(request('revoke'))).status).toBe(200)
  await expect(authenticateMcp(tokenRequest(rotated))).rejects.toMatchObject({ status: 401 })
  const actions = (
    await state.db.query<{ action: string }>('SELECT action FROM sports_mcp_audit ORDER BY id')
  ).rows.map((r) => r.action)
  expect(actions).toEqual(['access.grant', 'access.rotate', 'access.revoke'])
})
it('enforces expiry and per-token quotas in SQL', async () => {
  const { token } = await (await POST(request('grant'))).json()
  await state.db.exec('UPDATE sports_mcp_grants SET window_requests=60')
  await expect(authenticateMcp(tokenRequest(token))).rejects.toMatchObject({ status: 429 })
  await state.db.exec("UPDATE sports_mcp_grants SET window_started_at=now()-interval '2 minutes'")
  expect(await authenticateMcp(tokenRequest(token))).toBeTruthy()
  await state.db.exec("UPDATE sports_mcp_grants SET expires_at=now()-interval '1 second'")
  await expect(authenticateMcp(tokenRequest(token))).rejects.toMatchObject({ status: 401 })
})
it('blocks anonymous, non-admin, foreign-origin and newly deauthorized actors', async () => {
  state.user = null
  expect((await POST(request('grant'))).status).toBe(401)
  expect((await GET()).status).toBe(401)
  state.user = { id: actor, isOperator: false }
  expect((await POST(request('grant'))).status).toBe(403)
  state.user = { id: actor, isOperator: true }
  expect((await POST(request('grant', 'analyst@example.test', 'https://evil.test'))).status).toBe(403)
  state.recheck = false
  expect((await POST(request('grant'))).status).toBe(403)
  expect((await state.db.query('SELECT * FROM sports_mcp_grants')).rows).toHaveLength(0)
})

const verifier = 'a'.repeat(50)
async function oauthSetup() {
  await POST(request('grant'))
  const client = await registerClient({
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    token_endpoint_auth_method: 'none',
  })
  const params = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
    response_type: 'code',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    state: 'opaque-state',
    scope: 'sports:read',
    resource: MCP_RESOURCE,
  })
  return { client, params }
}
it('requires a verified invited identity and enforces PKCE, code replay and client binding', async () => {
  const { client, params } = await oauthSetup()
  await bindMcpGrant(actor, 'other@example.test')
  await expect(authorizeUser(actor, params)).rejects.toMatchObject({ error: 'access_denied' })
  await bindMcpGrant(actor, 'analyst@example.test')
  const target = new URL(await authorizeUser(actor, params))
  expect(target.searchParams.get('state')).toBe('opaque-state')
  expect(target.searchParams.get('iss')).toBe('https://admin.padelnachos.com')
  const exchange = new URLSearchParams({
    grant_type: 'authorization_code',
    code: target.searchParams.get('code')!,
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
    code_verifier: 'b'.repeat(50),
    resource: MCP_RESOURCE,
  })
  await expect(exchangeToken(exchange)).rejects.toMatchObject({ error: 'invalid_grant' })
  exchange.set('code_verifier', verifier)
  exchange.set('client_id', 'wrong-client')
  await expect(exchangeToken(exchange)).rejects.toMatchObject({ error: 'invalid_grant' })
  exchange.set('client_id', client.client_id)
  const tokens = await exchangeToken(exchange)
  expect(await authenticateMcp(tokenRequest(tokens.access_token))).toBeTruthy()
  await expect(exchangeToken(exchange)).rejects.toMatchObject({ error: 'invalid_grant' })
  const refresh = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: tokens.refresh_token,
    client_id: client.client_id,
    resource: MCP_RESOURCE,
  })
  const rotated = await exchangeToken(refresh)
  await expect(authenticateMcp(tokenRequest(tokens.access_token))).rejects.toMatchObject({ status: 401 })
  await expect(exchangeToken(refresh)).rejects.toMatchObject({ error: 'invalid_grant' })
  expect(await authenticateMcp(tokenRequest(rotated.access_token))).toBeTruthy()
  await POST(request('revoke'))
  await expect(authenticateMcp(tokenRequest(rotated.access_token))).rejects.toMatchObject({ status: 401 })
  await expect(
    exchangeToken(
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: rotated.refresh_token,
        client_id: client.client_id,
      }),
    ),
  ).rejects.toMatchObject({ error: 'invalid_grant' })
})
it('limits callbacks, audience, scopes and PKCE method', async () => {
  for (const uri of [
    'https://evil.test/callback',
    'http://claude.ai/api/mcp/auth_callback',
    'https://chatgpt.com/redirect?url=https://evil.test',
    'https://claude.ai/api/mcp/auth_callback#secret',
  ])
    expect(validRedirect(uri)).toBe(false)
  const { params } = await oauthSetup()
  for (const [key, value] of [
    ['resource', 'https://evil.test'],
    ['scope', 'admin:write'],
    ['code_challenge_method', 'plain'],
    ['redirect_uri', 'https://evil.test'],
  ]) {
    const bad = new URLSearchParams(params)
    bad.set(key, value)
    await expect(validateAuthorization(bad)).rejects.toThrow()
  }
  await expect(registerClient({ redirect_uris: ['https://evil.test'] })).rejects.toThrow()
})
it('expires access tokens and invalidates OAuth on admin rotation', async () => {
  const { client, params } = await oauthSetup()
  await bindMcpGrant(actor, 'analyst@example.test')
  const url = new URL(await authorizeUser(actor, params))
  const tokens = await exchangeToken(
    new URLSearchParams({
      grant_type: 'authorization_code',
      code: url.searchParams.get('code')!,
      client_id: client.client_id,
      redirect_uri: client.redirect_uris[0],
      code_verifier: verifier,
    }),
  )
  const grant = await authenticateMcp(tokenRequest(tokens.access_token))
  await state.db.exec("UPDATE sports_mcp_oauth_tokens SET access_expires_at=now()-interval '1 second'")
  await expect(authenticateMcp(tokenRequest(tokens.access_token))).rejects.toMatchObject({ status: 401 })
  await expect(assertActiveGrant(grant)).rejects.toMatchObject({ status: 401 })
  await POST(request('rotate'))
  await expect(
    exchangeToken(
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
        client_id: client.client_id,
      }),
    ),
  ).rejects.toMatchObject({ error: 'invalid_grant' })
})

it('isolates ChatGPT grants, reviewed starts, OAuth, discovery, tools and disconnect from analyst access', async () => {
  await state.db
    .exec(`CREATE TABLE sports_mcp.player_tournament_starts(season int,through_date date,profile_id int,player text,category text,country text,tournament text,starts_on date,tour text,tier text,edition_id int,private_field text);
 INSERT INTO sports_mcp.player_tournament_starts VALUES
 (2026,'2026-12-06',1,'Agustín Tapia','men','AR','Event 1','2026-01-01','Premier Padel','P1',1,'secret'),
 (2026,'2026-12-06',1,'Agustín Tapia','men','AR','Event 2','2026-02-01','Premier Padel','P1',2,'secret'),
 (2026,'2026-12-06',2,'Gemma Triay','women','ES','Event 1','2026-01-01','Premier Padel','P1',1,'secret'),
 (2026,'2026-12-06',3,'Arturo Coello','men','ES','Event 1','2026-01-01','Premier Padel','P1',1,'secret'),
 (2026,'2026-12-06',4,'Rodrigo Coello Manso','men','ES','Event 3','2026-03-01','FIP Tour','FIP',3,'secret'),
 (2026,'2026-12-06',5,'Hidden','women','ES','Private','2026-03-01','Amateur','local',4,'secret');`)
  await state.db.exec(
    readFileSync(
      new URL('../../../../../../supabase/migrations/20261227150000_chatgpt_padel.sql', import.meta.url),
      'utf8',
    ),
  )
  await state.db.exec('SET ROLE padel_chatgpt_login')
  try {
    for (const name of [
      'sports_mcp.operator_scouting_sessions',
      'public.users',
      'public.chatgpt_mcp_grants',
      'sports_mcp.player_tournament_starts',
    ]) {
      await expect(state.db.query('SELECT * FROM ' + name)).rejects.toThrow()
    }
    const client = state.db as unknown as PoolClient
    expect(await activity(client, { minimum: 1 })).toMatchObject({ men: 3, women: 1, through: '2026-12-06' })
    expect(await activity(client, { minimum: 2 })).toMatchObject({ men: 1, women: 0 })
    expect(await activity(client, { names: ['Agustin Tapia'], limit: 1 })).toMatchObject({
      results: [{ tournaments: 2, events: [{ tournament: 'Event 2' }] }],
    })
    expect(await activity(client, { names: ['Tapia', 'Triay'] })).toMatchObject({
      results: [{ tournaments: 2 }, { tournaments: 1 }],
    })
    const partial = await activity(client, { names: ['Coello', 'Hidden'] })
    expect(partial).toMatchObject({ results: [{ status: 'ask_for_full_name' }, { status: 'no_match' }] })
    expect(JSON.stringify(partial)).not.toContain('secret')
    expect(await activity(client, { season: 2020 })).toMatchObject({ status: 'unavailable' })
  } finally {
    await state.db.exec('RESET ROLE')
  }
  expect((await pilotDiscovery(tokenRequest(''))).status).toBe(405)
  expect((await pilotDiscovery(new Request(resource))).headers.get('www-authenticate')).toContain(
    'api/mcp/chatgpt',
  )
  expect(issuer).toBe('https://admin.padellabs.tech/mcp/chatgpt')
  expect(resource).toBe('https://admin.padellabs.tech/api/mcp/chatgpt')
  expect(await (await metadata()).json()).toMatchObject({
    issuer,
    registration_endpoint: resource + '/register',
  })
  expect(await (await discovery()).json()).toMatchObject({ resource, authorization_servers: [issuer] })
  expect((await pilotAdmin(request('grant', 'analyst@example.test', 'https://foreign.test'))).status).toBe(
    403,
  )
  state.user = null
  expect((await pilotAdmin(request('grant'))).status).toBe(401)
  state.user = { id: actor, isOperator: true }
  const pilot = await (await pilotAdmin(request('grant'))).json()
  expect(pilot).toEqual({ ok: true })
  expect((await (await listPilot()).json()).grants).toHaveLength(1)
  expect((await (await GET()).json()).grants).toHaveLength(0)
  const manual = await (await POST(request('grant'))).json()
  await expect(authenticateMcp(tokenRequest(manual.token), 'chatgpt')).rejects.toMatchObject({ status: 401 })
  await expect(
    registerClient({ redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }, 'chatgpt'),
  ).rejects.toThrow()
  const redirect_uri = 'https://chatgpt.com/connector_platform_oauth_redirect'
  const { client_id } = await registerClient({ redirect_uris: [redirect_uri] }, 'chatgpt')
  const params = new URLSearchParams({
    client_id,
    redirect_uri,
    response_type: 'code',
    resource,
    scope,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    state: 'opaque',
  })
  await bindMcpGrant(actor, 'wrong@example.test', 'chatgpt')
  await expect(authorizeUser(actor, params, 'chatgpt')).rejects.toMatchObject({ error: 'access_denied' })
  await bindMcpGrant(actor, 'analyst@example.test', 'chatgpt')
  await expect(validateAuthorization(params)).rejects.toThrow()
  async function issue() {
    const target = new URL(await authorizeUser(actor, params, 'chatgpt'))
    expect(target.searchParams.get('iss')).toBe(issuer)
    expect(target.searchParams.get('state')).toBe('opaque')
    const exchange = new URLSearchParams({
      client_id,
      redirect_uri,
      resource,
      code: target.searchParams.get('code')!,
      code_verifier: verifier,
      grant_type: 'authorization_code',
    })
    await expect(exchangeToken(exchange)).rejects.toThrow()
    const tokens = await exchangeToken(exchange, 'chatgpt')
    await expect(exchangeToken(exchange, 'chatgpt')).rejects.toThrow()
    expect(tokens.scope).toBe(scope)
    return tokens
  }
  const tokens = await issue()
  await expect(authenticateMcp(tokenRequest(tokens.access_token))).rejects.toMatchObject({ status: 401 })
  const grant = await authenticateMcp(tokenRequest(tokens.access_token), 'chatgpt')
  expect(await connected(grant.id)).toBe(true)
  const call = async (method: string, params = {}, bearer: string | null = tokens.access_token) =>
    await (
      await pilotMcp(
        new Request(resource, {
          method: 'POST',
          headers: {
            ...(bearer !== null ? { authorization: 'Bearer ' + bearer } : {}),
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        }),
      )
    ).json()
  const tools = (await call('tools/list')).result.tools
  expect(tools.map((t: { name: string }) => t.name)).toEqual([
    'get_player_activity',
    'list_player_tournaments',
    'compare_player_activity',
    'count_players_by_starts',
  ])
  expect(tools.every((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint)).toBe(
    true,
  )
  vi.stubEnv('CHATGPT_MCP_DATABASE_URL', 'postgresql://localhost/fixture')
  try {
    const result = await call('tools/call', {
      name: 'get_player_activity',
      arguments: { player: 'Tapia', season: 2026 },
    })
    expect(result.result.structuredContent).toMatchObject({ results: [{ tournaments: 2, premier_padel: 2 }] })
    expect(JSON.stringify(result)).not.toContain('private_field')
    expect((await call('tools/list', {}, null)).error).toContain('token')
    vi.stubEnv('CHATGPT_MCP_ACCESS', 'mixed')
    const anonymous = async (name: string, args: Record<string, unknown>) =>
      (await call('tools/call', { name, arguments: args }, null)).result
    const list = (await call('tools/list', {}, null)).result.tools
    expect(
      list
        .filter((t: { _meta: { securitySchemes: { type: string }[] } }) =>
          t._meta.securitySchemes.some((x) => x.type === 'noauth'),
        )
        .map((t: { name: string }) => t.name),
    ).toEqual(['get_player_activity', 'compare_player_activity'])
    expect(
      (await anonymous('get_player_activity', { player: 'Tapia', season: 2026 })).structuredContent,
    ).toEqual(result.result.structuredContent)
    expect(
      (await anonymous('compare_player_activity', { first: 'Tapia', second: 'Triay' })).structuredContent
        .results,
    ).toHaveLength(2)
    for (const [name, args] of [
      ['list_player_tournaments', { player: 'Tapia' }],
      ['count_players_by_starts', { minimum: 2 }],
    ] as const) {
      const locked = await anonymous(name, args)
      expect(locked.isError).toBe(true)
      expect(locked._meta['mcp/www_authenticate'][0]).toContain('/api/mcp/chatgpt')
      expect(locked.structuredContent).toBeUndefined()
      const allowed = await call('tools/call', { name, arguments: args })
      expect(allowed.result.structuredContent).toBeTruthy()
    }
    expect((await call('tools/list', {}, 'invalid')).error).toContain('token')
    expect((await GET()).status).toBe(200)
  } finally {
    vi.unstubAllEnvs()
  }
  await state.db.exec("UPDATE users SET email='changed@example.test'")
  await expect(authenticateMcp(tokenRequest(tokens.access_token), 'chatgpt')).rejects.toMatchObject({
    status: 401,
  })
  await state.db.exec("UPDATE users SET email='analyst@example.test'")
  const denied = await call('tools/call', { name: 'query_sports', arguments: { sql: 'select 1' } })
  expect(denied.error || denied.result.isError).toBeTruthy()
  await disconnect(actor, grant.id)
  expect(await connected(grant.id)).toBe(false)
  await expect(assertActiveGrant(grant)).rejects.toThrow()
  await expect(
    exchangeToken(
      new URLSearchParams({ grant_type: 'refresh_token', client_id, refresh_token: tokens.refresh_token }),
      'chatgpt',
    ),
  ).rejects.toThrow()
  const reconnected = await issue()
  expect((await pilotAdmin(request('revoke'))).status).toBe(200)
  await expect(authenticateMcp(tokenRequest(reconnected.access_token), 'chatgpt')).rejects.toThrow()
  expect(await authenticateMcp(tokenRequest(manual.token))).toBeTruthy()
}, 30000)
