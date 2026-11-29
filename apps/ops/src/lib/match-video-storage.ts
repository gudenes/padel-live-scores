import {S3Client,GetObjectCommand} from '@aws-sdk/client-s3'
import {getSignedUrl} from '@aws-sdk/s3-request-presigner'
export function videoStorageReady(){return ['R2_ACCOUNT_ID','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','R2_VIDEO_BUCKET'].every(k=>!!process.env[k])}
export function videoStorage(){
 if(!videoStorageReady())throw Error('Video storage is not connected yet.')
 return {Bucket:process.env.R2_VIDEO_BUCKET!,client:new S3Client({region:'auto',endpoint:`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID!,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY!},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'})}
}
export async function playbackVideo(row:any,options:{direct?:boolean}={}){
 const relayUrl=`/api/internal/match-video/${row.match_id}/playback?kind=${encodeURIComponent(row.match_kind)}&video=${row.id}`
 const {client,Bucket}=videoStorage()
 const directUrl=await getSignedUrl(client,new GetObjectCommand({Bucket,Key:row.object_key}),{expiresIn:86400})
 // Keep url as the reliable relay for calibration/workspace consumers. The report
 // player opts into directUrl with automatic fallback; bearer-auth workers keep url direct.
 return {id:row.id,name:row.file_name,size:Number(row.byte_size),duration:row.duration_seconds,offset:row.broadcast_offset,url:options.direct?directUrl:relayUrl,...(!options.direct?{directUrl}:{}),expiresAt:Date.now()+86400000}
}
