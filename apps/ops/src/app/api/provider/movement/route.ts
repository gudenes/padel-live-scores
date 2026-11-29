import {verifyProviderScope} from '@/lib/scouting/intelligence/provider-scope'
import {relayMovement} from '@/lib/scouting/intelligence/movement-relay'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
export async function POST(request:Request){
 const secret=process.env.HUB_MOVEMENT_RELAY_SECRET??''
 if(secret.length<32)return Response.json({error:'Movement relay unavailable.'},{status:503,headers})
 const reader=request.body?.getReader();if(!reader)return Response.json({error:'Unauthorized.'},{status:401,headers})
 let size=0;const chunks:Uint8Array[]=[]
 try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>65536){await reader.cancel();return Response.json({error:'Request too large.'},{status:413,headers})}chunks.push(part.value)}}catch{return Response.json({error:'Invalid request.'},{status:400,headers})}
 const body=Buffer.concat(chunks).toString('utf8');let scope
 try{scope=verifyProviderScope(body,request.headers.get('X-Hub-Signature'),secret)}catch{return Response.json({error:'Unauthorized.'},{status:401,headers})}
 try{
  const bytes=await relayMovement(scope,JSON.parse(body),AbortSignal.any([request.signal,AbortSignal.timeout(20000)]))
  return new Response(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'application/json','Content-Length':String(bytes.length)}})
 }catch{return Response.json({error:'Movement asset unavailable.'},{status:503,headers})}
}
