import { chatgptMetadata } from '@/lib/mcp/oauth'
export async function GET() {
  return Response.json(chatgptMetadata, {
    headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' },
  })
}
