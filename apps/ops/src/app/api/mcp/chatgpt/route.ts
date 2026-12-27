import { getMcp, postMcp } from '@/lib/mcp/transport'
export { DELETE } from '@/lib/mcp/transport'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export function GET(request: Request) {
  return getMcp(request, 'chatgpt')
}
export function POST(request: Request) {
  return postMcp(request, 'chatgpt')
}
