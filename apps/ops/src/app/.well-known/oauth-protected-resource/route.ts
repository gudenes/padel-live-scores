import {resourceMetadata} from '@/lib/mcp/oauth'
export async function GET(){return Response.json(resourceMetadata,{headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'public, max-age=300'}})}
