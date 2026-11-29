import {GetObjectCommand} from '@aws-sdk/client-s3'
import {pgPool} from '@/lib/db'
import {videoStorage} from '@/lib/match-video-storage'
import type {ProviderScope} from './provider-scope'
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export const MOVEMENT_ASSET_LIMIT=24*1024*1024
/** Authority comes only from the verified gateway grant; never from a client object key. */
export async function relayMovement(scope:ProviderScope,input:{playerId:string;matchId:string;analysisId:string;resource:string},signal:AbortSignal){
 const {playerId,matchId,analysisId,resource}=input
 if(![playerId,matchId,analysisId].every(v=>typeof v==='string'&&uuid.test(v))||typeof resource!=='string'||!/^(?:movement-)?\d{3,4}\.json$/.test(resource))throw Error('Invalid movement request')
 if(!scope.players.some(p=>p.id===playerId&&p.matches.includes(matchId)))throw Error('Match access denied')
 const row=(await pgPool().query(`select j.result from lab_vision_jobs j
 join match_video_uploads v on v.id=j.video_id
 join matches m on m.id=v.match_id
 where j.id=$1 and v.match_id=$2 and v.match_kind='canonical' and v.status='ready' and j.status='complete'
 and $3::uuid=ANY(ARRAY[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id])
 and m.scheduled_at >= $4::date and m.scheduled_at < $5::date`,[analysisId,matchId,playerId,`${scope.year}-01-01`,`${Number(scope.year)+1}-01-01`])).rows[0]
 const viewer=row?.result?.viewer,index=Number(resource.replace('movement-','').split('.')[0])
 if(!viewer||!Number.isSafeInteger(viewer.manifest?.chunks)||index>=viewer.manifest.chunks||index<Math.floor(viewer.manifest.start/60)||!viewer.prefix?.startsWith(`analysis/${analysisId}/`)||viewer.prefix.includes('..')||(resource.startsWith('movement-')&&viewer.manifest.movement?.version!==1))throw Error('Unavailable movement asset')
 const {client,Bucket}=videoStorage()
 const object=await client.send(new GetObjectCommand({Bucket,Key:viewer.prefix+resource}),{abortSignal:signal})
 if(!object.Body||!object.ContentLength||object.ContentLength>MOVEMENT_ASSET_LIMIT)throw Error('Invalid movement size')
 const parts:Uint8Array[]=[];let size=0
 for await(const chunk of object.Body as AsyncIterable<Uint8Array>){size+=chunk.length;if(size>MOVEMENT_ASSET_LIMIT)throw Error('Movement exceeds limit');parts.push(chunk)}
 if(size!==object.ContentLength)throw Error('Incomplete movement asset')
 return Buffer.concat(parts)
}
