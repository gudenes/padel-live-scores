import {verifyProviderScope} from '@/lib/scouting/intelligence/provider-scope'
import {providerMatch} from '@/lib/scouting/intelligence/provider-match'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store'}
export async function POST(request:Request){
 const secret=process.env.HUB_PROVIDER_SECRET??''
 if(secret.length<32)return Response.json({error:'Provider unavailable.'},{status:503,headers})
 // Bound actual streamed input, not just the untrusted Content-Length header.
 const reader=request.body?.getReader();if(!reader)return Response.json({error:'Unauthorized.'},{status:401,headers})
 let size=0;const chunks:Uint8Array[]=[]
 while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>65536){await reader.cancel();return Response.json({error:'Request too large.'},{status:413,headers})}chunks.push(part.value)}
 let scope
 try{scope=verifyProviderScope(Buffer.concat(chunks).toString('utf8'),request.headers.get('X-Hub-Signature'),secret)}catch{return Response.json({error:'Unauthorized.'},{status:401,headers})}
 const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 try{return Response.json(await providerMatch(scope,body.playerId,body.matchId,body.resource,body.analysisId),{headers})}
 catch{return Response.json({error:'Match review unavailable.'},{status:503,headers})}
}
