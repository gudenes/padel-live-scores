import { registerClient, OAuthError } from '@/lib/mcp/oauth'
import { oauthBody, oauthJson, oauthFailure } from '@/lib/mcp/oauth-http'
export async function POST(request: Request) {
  try {
    const text = await oauthBody(request)
    let body
    try {
      body = JSON.parse(text)
    } catch {
      throw new OAuthError('invalid_request', 'Invalid JSON.')
    }
    return oauthJson(await registerClient(body, 'chatgpt'), 201)
  } catch (error) {
    return oauthFailure(error)
  }
}
