import { getAccess, changeAccess } from '@/lib/mcp/admin'
export function GET() {
  return getAccess('chatgpt')
}
export function POST(request: Request) {
  return changeAccess(request, 'chatgpt')
}
