import { type Channel, scope } from './channel'
import { createChatGPTServer } from './tournaments'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { authenticateMcp, McpAccessError } from '@/lib/mcp/access'
import { createSportsServer } from '@/lib/mcp/server'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
function challenge(channel: Channel) {
  const suffix = channel === 'chatgpt' ? '/chatgpt' : ''
  return `Bearer resource_metadata="https://admin.padelnachos.com/.well-known/oauth-protected-resource/api/mcp${suffix}", scope="${channel === 'chatgpt' ? scope : 'sports:read'}"`
}
export async function postMcp(request: Request, channel: Channel) {
  if (request.headers.has('origin') && !hasAdminRequestOrigin(request))
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  try {
    const grantId = await authenticateMcp(request, channel)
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
    const server = channel === 'chatgpt' ? createChatGPTServer(grantId) : createSportsServer(grantId)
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
  if (!request.headers.has('authorization'))
    return Response.json(
      { error: 'Authentication required.' },
      { status: 401, headers: { 'WWW-Authenticate': challenge(channel), 'Cache-Control': 'no-store' } },
    )
  return new Response(null, { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } })
}
export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } })
}
