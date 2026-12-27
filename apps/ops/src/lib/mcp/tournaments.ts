import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Pool, type PoolClient } from 'pg'
import { z } from 'zod'
import { assertActiveGrant, auditMcp, type McpGrant } from './access'
import { scope, mixedAccess, padelChallenge } from './channel'
import { check } from '../rate-limit'

let pool: Pool | undefined
function connection() {
  if (pool) return pool
  const url = new URL(process.env.CHATGPT_MCP_DATABASE_URL ?? '')
  for (const key of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat'])
    url.searchParams.delete(key)
  const ca = process.env.MCP_DATABASE_CA_CERT?.replace(/\\n/g, '\n')
  return (pool = new Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    max: 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  }))
}

type Entry = {
  profile_id: number
  player: string
  category: string
  country: string | null
  tournaments: number
  premier_padel: number
  fip_tour: number
  through: string
}
type Question = { season?: number; names?: string[]; limit?: number; minimum?: number }
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export async function activity(client: Pick<PoolClient, 'query'>, question: Question) {
  const season =
    question.season ??
    (await client.query('SELECT max(season) AS season FROM padel_chatgpt.starts')).rows[0].season
  const { rows } = await client.query<Entry>(
    `SELECT profile_id,player,category,country,to_char(through_date,'YYYY-MM-DD') AS through,
   count(*)::int AS tournaments,count(*) FILTER (WHERE tour='Premier Padel')::int AS premier_padel,
   count(*) FILTER (WHERE tour='FIP Tour')::int AS fip_tour FROM padel_chatgpt.starts
   WHERE season=$1 GROUP BY profile_id,player,category,country,through_date ORDER BY player,profile_id`,
    [season],
  )
  if (!rows.length)
    return {
      season,
      status: 'unavailable',
      message: 'No reviewed tournament starts for this season. Do not infer zero.',
    }
  const coverage = {
    season,
    through: rows[0].through,
    source: 'Padel Labs · reviewed Premier Padel and FIP Tour starts',
    method:
      'One start per edition, qualifying or main draw. Excludes byes, walkovers and registrations alone.',
  }
  if (question.minimum !== undefined) {
    const count = (group: string) =>
      rows.filter((p) => p.category === group && p.tournaments >= question.minimum!).length
    return { ...coverage, minimum: question.minimum, men: count('men'), women: count('women') }
  }
  const results = []
  for (const raw of question.names ?? []) {
    const name = normalize(raw)
    const exact = rows.filter((p) => normalize(p.player) === name)
    const matches = exact.length
      ? exact
      : rows.filter(
          (p) => name && name.split(' ').every((word) => normalize(p.player).split(' ').includes(word)),
        )
    if (matches.length !== 1) {
      results.push({
        requested: raw,
        status: matches.length ? 'ask_for_full_name' : 'no_match',
        options: matches.slice(0, 8).map(({ player, category, country }) => ({ player, category, country })),
      })
      continue
    }
    const { profile_id, ...stats } = matches[0]
    if (question.limit) {
      const events = await client.query(
        `SELECT tournament,to_char(starts_on,'YYYY-MM-DD') AS starts_on,tour,tier
     FROM padel_chatgpt.starts WHERE season=$1 AND profile_id=$2 ORDER BY starts_on DESC,edition_id DESC LIMIT $3`,
        [season, profile_id, question.limit],
      )
      results.push({ ...stats, events: events.rows })
    } else results.push(stats)
  }
  return { ...coverage, results }
}

async function read(question: Question) {
  const client = await connection().connect()
  let discard = false
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const identity = await client.query('SELECT current_user AS name')
    if (identity.rows[0]?.name !== 'padel_chatgpt_login') throw Error('Incorrect database identity')
    await client.query('SET LOCAL search_path=pg_catalog')
    await client.query("SET LOCAL statement_timeout='6s'")
    const data = await activity(client, question)
    await client.query('COMMIT')
    return data
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      discard = true
    }
    throw error
  } finally {
    client.release(discard)
  }
}
export function createChatGPTServer(grant?: McpGrant) {
  const mixed = mixedAccess()
  if (grant ? grant.channel !== 'chatgpt' || !grant.oauthAccessHash : !mixed)
    throw Error('ChatGPT authorization required')
  const server = new McpServer(
    { name: 'padel-labs', version: '1.1.0' },
    {
      instructions:
        'Only reviewed professional tournament participation is available. Include the season and cutoff. Ask for clarification on ambiguous names. Do not infer match results or rankings.',
    },
  )
  const publicTools = new Set(['activity', 'compare'])
  const isPublic = (tool: string) => mixed && publicTools.has(tool)
  async function run(tool: string, question: Question) {
    if (!grant && !isPublic(tool)) {
      return {
        isError: true,
        _meta: { 'mcp/www_authenticate': [padelChallenge] },
        content: [
          {
            type: 'text' as const,
            text: 'Link an invited Padel Labs account to use this feature. Player totals and comparisons are available without linking.',
          },
        ],
      }
    }
    if (!grant && !check('chatgpt-public-lookups', 120, 60_000).allowed) {
      return {
        isError: true,
        content: [
          { type: 'text' as const, text: 'The public lookup limit has been reached. Retry in a minute.' },
        ],
      }
    }
    try {
      if (grant) await assertActiveGrant(grant)
      if (grant) await auditMcp(grant.id, tool + '.started', 'chatgpt')
      const result = await read(question)
      if (grant) await assertActiveGrant(grant)
      if (grant) await auditMcp(grant.id, tool + '.completed', 'chatgpt')
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], structuredContent: result }
    } catch {
      if (grant) await auditMcp(grant.id, tool + '.failed', 'chatgpt').catch(() => {})
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text: 'Unable to read reviewed starts. Retry later or check your Padel Labs connection.',
          },
        ],
      }
    }
  }
  const season = z
    .number()
    .int()
    .min(2000)
    .max(2100)
    .optional()
    .describe('Year. Omit for the latest reviewed season.')
  const player = z.string().trim().min(2).max(100)
  const hints = (tool: string) => ({
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: {
      securitySchemes: [...(isPublic(tool) ? [{ type: 'noauth' }] : []), { type: 'oauth2', scopes: [scope] }],
    },
  })
  server.registerTool(
    'get_player_activity',
    {
      ...hints('activity'),
      title: 'Player tournament starts',
      description: 'Look up reviewed starts by player name, split by tour.',
      inputSchema: { player, season },
    },
    (a) => run('activity', { names: [a.player], season: a.season }),
  )
  server.registerTool(
    'list_player_tournaments',
    {
      ...hints('events'),
      title: 'Tournament history',
      description: 'List events a player started, newest first.',
      inputSchema: { player, season, limit: z.number().int().min(1).max(100).default(20) },
    },
    (a) => run('events', { names: [a.player], season: a.season, limit: a.limit }),
  )
  server.registerTool(
    'compare_player_activity',
    {
      ...hints('compare'),
      title: 'Compare players',
      description: 'Compare individual tournament counts for two players, regardless of pairing.',
      inputSchema: { first: player, second: player, season },
    },
    (a) => run('compare', { names: [a.first, a.second], season: a.season }),
  )
  server.registerTool(
    'count_players_by_starts',
    {
      ...hints('counts'),
      title: 'Count players by tournament starts',
      description: 'Count men and women with at least the specified number of starts, inclusive.',
      inputSchema: { season, minimum: z.number().int().min(1).max(500) },
    },
    (a) => run('counts', a),
  )
  return server
}
