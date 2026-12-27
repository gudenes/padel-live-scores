import { exchangeToken, OAuthError } from '@/lib/mcp/oauth'
import { oauthBody, oauthJson, oauthFailure } from '@/lib/mcp/oauth-http'
export async function POST(request: Request) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))
      throw new OAuthError('invalid_request', 'Use application/x-www-form-urlencoded.')
    return oauthJson(await exchangeToken(new URLSearchParams(await oauthBody(request)), 'chatgpt'))
  } catch (error) {
    return oauthFailure(error)
  }
}
