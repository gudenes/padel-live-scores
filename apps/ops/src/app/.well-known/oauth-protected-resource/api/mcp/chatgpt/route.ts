import { chatgptResource } from '@/lib/mcp/oauth'
export async function GET() {
  return Response.json(chatgptResource, {
    headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' },
  })
}
