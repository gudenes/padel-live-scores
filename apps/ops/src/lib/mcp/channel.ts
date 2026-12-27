// Chosen by the route, never from a query parameter or client metadata.
export type Channel = 'sports' | 'chatgpt'
export function table(channel: Channel) {
  return channel === 'chatgpt' ? 'public.chatgpt_mcp_' : 'public.sports_mcp_'
}
export const setupPath = '/mcp/chatgpt'
export const issuer = 'https://admin.padelnachos.com' + setupPath
export const resource = 'https://admin.padelnachos.com/api/mcp/chatgpt'
export const scope = 'padel:read'

// A changed account email must not silently transfer an active invitation.
export function currentIdentity(channel: Channel) {
  return channel === 'chatgpt'
    ? ' AND EXISTS (SELECT 1 FROM public.users u WHERE u.id=chatgpt_mcp_grants.user_id AND lower(trim(u.email))=chatgpt_mcp_grants.email)'
    : ''
}
