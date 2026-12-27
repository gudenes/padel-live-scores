import { chatgptOrigin } from '@/lib/mcp/channel'
// Public verification value from the submission portal. Never use an API key here.
export const dynamic = 'force-dynamic'
export function GET(request: Request) {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (host !== new URL(chatgptOrigin).host) return new Response(null, { status: 404 })
  const challenge = process.env.PADEL_CHATGPT_DOMAIN_CHALLENGE
  const headers = {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }
  if (!challenge || challenge.trim() !== challenge || /[\r\n]/.test(challenge)) {
    return new Response(null, { status: 404, headers })
  }
  return new Response(challenge, { headers })
}
