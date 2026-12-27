// Chosen by the route, never from a query parameter or client metadata.
export type Channel = 'sports' | 'chatgpt'
export function table(channel: Channel) {
  return channel === 'chatgpt' ? 'public.chatgpt_mcp_' : 'public.sports_mcp_'
}
export const setupPath = '/mcp/chatgpt'
export const chatgptOrigin = 'https://admin.padellabs.tech'
export const issuer = chatgptOrigin + setupPath
export const resource = chatgptOrigin + '/api' + setupPath
export const scope = 'padel:read'

// A changed account email must not silently transfer an active invitation.
export function currentIdentity(channel: Channel) {
  return channel === 'chatgpt'
    ? ' AND EXISTS (SELECT 1 FROM public.users u WHERE u.id=chatgpt_mcp_grants.user_id AND lower(trim(u.email))=chatgpt_mcp_grants.email)'
    : ''
}

// Both transports and tool metadata must agree. Release only after the
// distributor has approved publishing reviewed player totals.
export function mixedAccess() {
  return process.env.CHATGPT_MCP_ACCESS === 'mixed'
}
export const padelChallenge = `Bearer resource_metadata="${chatgptOrigin}/.well-known/oauth-protected-resource/api${setupPath}", scope="${scope}"`

// No speculative listing links. Only use the ChatGPT URL copied after publication.
export function listingUrl() {
  if (!mixedAccess() || !process.env.CHATGPT_PLUGIN_LISTING_URL) return null
  try {
    const url = new URL(process.env.CHATGPT_PLUGIN_LISTING_URL)
    if (url.origin !== 'https://chatgpt.com' || url.username || url.password || url.pathname === '/')
      return null
    return url.href
  } catch {
    return null
  }
}
