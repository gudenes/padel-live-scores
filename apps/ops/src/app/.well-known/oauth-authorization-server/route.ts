import {oauthMetadata} from '@/lib/mcp/oauth'
export async function GET(){return Response.json(oauthMetadata,{headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'public, max-age=300'}})}
