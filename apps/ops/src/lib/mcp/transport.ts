import { type Channel, mixedAccess, padelChallenge } from './channel'
import { check } from '../rate-limit'
import { createChatGPTServer } from './tournaments'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { authenticateMcp, McpAccessError } from '@/lib/mcp/access'
import { createSportsServer } from '@/lib/mcp/server'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
function challenge(channel: Channel) {
  return channel === 'chatgpt'
    ? padelChallenge
    : 'Bearer resource_metadata="https://admin.padelnachos.com/.well-known/oauth-protected-resource/api/mcp", scope="sports:read"'
}
export async function postMcp(request: Request, channel: Channel) {
  const chatOrigin = channel === 'chatgpt' && request.headers.get('origin') === 'https://chatgpt.com'
  if (request.headers.has('origin') && !chatOrigin && !hasAdminRequestOrigin(request))
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  try {
    // Never downgrade invalid, expired or revoked credentials to anonymous.
    const anonymous = channel === 'chatgpt' && mixedAccess() && !request.headers.has('authorization')
    if (anonymous && !check('chatgpt-public-requests', 600, 60_000).allowed)
      throw new McpAccessError('Please retry in one minute.', 429)
    const grantId = anonymous ? undefined : await authenticateMcp(request, channel)
    // Bound actual streamed input, not merely the untrusted Content-Length header.
    const reader = request.body?.getReader()
    if (!reader) return Response.json({ error: 'JSON body required.' }, { status: 400 })
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 16000) {
        await reader.cancel()
        return Response.json({ error: 'Request too large.' }, { status: 413 })
      }
      chunks.push(value)
    }
    let parsedBody: unknown
    try {
      parsedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return Response.json({ error: 'Invalid JSON.' }, { status: 400 })
    }
    if (channel === 'sports' && !grantId) throw new McpAccessError('Authentication required.', 401)
    const server =
      channel === 'sports' && grantId ? createSportsServer(grantId) : createChatGPTServer(grantId)
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    try {
      await server.connect(transport)
      const response = await transport.handleRequest(request, { parsedBody })
      // JSON-only stateless responses are complete before closing the transport.
      const body = await response.arrayBuffer()
      const headers = new Headers(response.headers)
      headers.set('Cache-Control', 'no-store')
      return new Response(response.status === 204 || response.status === 202 ? null : body, {
        status: response.status,
        headers,
      })
    } finally {
      await server.close()
    }
  } catch (error) {
    const status = error instanceof McpAccessError ? error.status : 503
    return Response.json(
      { error: error instanceof McpAccessError ? error.message : 'MCP is temporarily unavailable.' },
      {
        status,
        headers: {
          'Cache-Control': 'no-store',
          ...(status === 401 ? { 'WWW-Authenticate': challenge(channel) } : {}),
          ...(status === 429 ? { 'Retry-After': '60' } : {}),
        },
      },
    )
  }
}
export async function getMcp(request: Request, channel: Channel) {
  if (!request.headers.has('authorization') && !(channel === 'chatgpt' && mixedAccess()))
    return Response.json(
      { error: 'Authentication required.' },
      { status: 401, headers: { 'WWW-Authenticate': challenge(channel), 'Cache-Control': 'no-store' } },
    )
  return new Response(null, { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } })
}
export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } })
}
