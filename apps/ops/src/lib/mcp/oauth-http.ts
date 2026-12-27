import {chatgptOrigin} from './channel'
import {OAuthError,MCP_ORIGIN} from './oauth'
import {check} from '../rate-limit'
import {getClientIp} from '../client-ip'
export function oauthJson(value:unknown,status=200){return Response.json(value,{status,headers:{'Cache-Control':'no-store','Pragma':'no-cache'}})}
export function oauthFailure(error:unknown){return error instanceof OAuthError?oauthJson({error:error.error,error_description:error.message},400):oauthJson({error:'server_error',error_description:'Authentication is temporarily unavailable.'},503)}
export async function oauthBody(request:Request){
 const origin=request.headers.get('origin')
 if(origin&&origin!==MCP_ORIGIN&&!(origin===chatgptOrigin&&new URL(request.url).pathname.startsWith('/api/mcp/chatgpt/'))&&!['https://chatgpt.com','https://claude.ai','https://claude.com'].includes(origin))throw new OAuthError('invalid_request','Invalid origin.')
 if(!check('mcp-oauth:'+(getClientIp(request.headers)??'unknown'),120,60000).allowed)throw new OAuthError('temporarily_unavailable','Too many authentication requests.')
 const reader=request.body?.getReader();if(!reader)throw new OAuthError('invalid_request','Request body required.')
 const chunks:Uint8Array[]=[];let size=0
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16000){await reader.cancel();throw new OAuthError('invalid_request','Request too large.')}chunks.push(value)}
 return Buffer.concat(chunks).toString('utf8')
}
