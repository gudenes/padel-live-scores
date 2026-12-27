import { getAccess, changeAccess } from '@/lib/mcp/admin'
export function GET() {
  return getAccess('sports')
}
export function POST(request: Request) {
  return changeAccess(request, 'sports')
}
