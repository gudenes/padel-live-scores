import {isAdminOrigin} from '../../admin-origins'
import {createHmac} from 'node:crypto'
import type {ProviderScope} from './provider-scope'
const LIMIT=24*1024*1024
export async function readRelayedMovement(scope:ProviderScope,playerId:string,matchId:string,analysisId:string,resource:string){
 const origin=process.env.HUB_MOVEMENT_RELAY_ORIGIN,secret=process.env.HUB_MOVEMENT_RELAY_SECRET??''
 if(!isAdminOrigin(origin)||secret.length<32)throw Error('Movement relay is not configured')
 if(!scope.players.some(p=>p.id===playerId&&p.matches.includes(matchId))||scope.exp<=Math.floor(Date.now()/1000))throw Error('Movement grant expired or unavailable')
 // Retain the original short lifetime. Background work cannot mint fresh team grants.
 const body=JSON.stringify({...scope,players:[{id:playerId,matches:[matchId]}],playerId,matchId,analysisId,resource})
 const response=await fetch(origin+'/api/provider/movement',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000),headers:{'Content-Type':'application/json','X-Hub-Signature':createHmac('sha256',secret).update(body).digest('hex')},body})
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json')||!response.body)throw Error('Movement relay unavailable')
 if(Number(response.headers.get('content-length'))>LIMIT){await response.body.cancel();throw Error('Movement relay response too large')}
 const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0
 for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>LIMIT){await reader.cancel();throw Error('Movement relay response too large')}parts.push(part.value)}
 return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
