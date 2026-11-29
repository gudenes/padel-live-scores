import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
import {AbortMultipartUploadCommand,CompleteMultipartUploadCommand,CreateMultipartUploadCommand,GetObjectCommand,HeadObjectCommand,PutObjectCommand,UploadPartCommand} from '@aws-sdk/client-s3'
import {pgPool} from '@/lib/db'
import {isUserOperator} from '@/lib/operators'
import {videoStorage} from '@/lib/match-video-storage'
import {jobBody,jobJson as json} from '@/lib/lab-vision-jobs'
import {viewerFile,viewerChunk} from '@/lib/lab-vision-results'
import {videoUuid} from '@/lib/scouting/match-video'
export const runtime='nodejs'
const PART=8*1024*1024
class TransferError extends Error {constructor(message:string,public status=400){super(message)}}
async function context(req:Request){
 const token=req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
 if(!token)throw new TransferError('Worker credential required.',401)
 const db=pgPool(),worker=(await db.query('select * from lab_vision_workers where token_hash=$1 and revoked_at is null',[createHash('sha256').update(token).digest('hex')])).rows[0]
 if(!worker||!await isUserOperator(worker.owner_user_id))throw new TransferError('Worker disconnected.',401)
 const id=req.headers.get('x-job-id'),attempt=req.headers.get('x-attempt-id')
 if(!videoUuid.test(id??'')||!videoUuid.test(attempt??''))throw new TransferError('Invalid job.')
 const job=(await db.query("select * from lab_vision_jobs where id=$1 and owner_user_id=$2 and worker_id=$3 and attempt_id=$4 and status='running' and lease_until>now()",[id,worker.owner_user_id,worker.id,attempt])).rows[0]
 if(!job)throw new TransferError('Job stopped or lease expired.',409)
 return {db,job,...videoStorage()}
}
function target(job:any,file:unknown){
 if(file==='results.tar.gz')return {Key:`analysis/${job.id}/${job.attempt_id}/results.tar.gz`,max:5*1024**3,type:'application/gzip'}
 const end=Math.min(job.setup.duration,job.setup.matchStart+job.setup.analysisSeconds)
 if(typeof file!=='string'||!viewerFile.test(file)||(file!=='manifest.json'&&viewerChunk(file)>=Math.ceil(end/60)))throw new TransferError('Invalid viewer asset.')
 return {Key:`analysis/${job.id}/${job.attempt_id}/viewer/${file}`,max:24*1024*1024,type:'application/json'}
}
function sign(body:string){return createHmac('sha256',process.env.R2_SECRET_ACCESS_KEY!).update('worker-transfer-v1:'+body).digest()}
function ticket(value:object){const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+sign(body).toString('base64url')}
function readTicket(value:unknown,job:any){
 if(typeof value!=='string'||value.length>4096)throw new TransferError('Invalid upload ticket.')
 const [body,sig,...extra]=value.split('.');const actual=Buffer.from(sig??'','base64url'),expected=sign(body)
 if(extra.length||actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new TransferError('Invalid upload ticket.')
 let t;try{t=JSON.parse(Buffer.from(body,'base64url').toString())}catch{throw new TransferError('Invalid upload ticket.')}
 if(t.job!==job.id||t.attempt!==job.attempt_id||t.expires<Date.now())throw new TransferError('Upload ticket expired or belongs to another attempt.',409)
 return t as {job:string;attempt:string;file:string;size:number;uploadId:string;expires:number}
}
async function bytes(req:Request,max:number){
 const reader=req.body?.getReader();if(!reader)throw new TransferError('Body required.')
 const parts:Uint8Array[]=[];let length=0
 for(;;){const r=await reader.read();if(r.done)break;length+=r.value.length;if(length>max){await reader.cancel();throw new TransferError('Transfer part too large.',413)}parts.push(r.value)}
 if(!length)throw new TransferError('Empty transfer part.')
 return Buffer.concat(parts,length)
}
async function handle(fn:()=>Promise<Response>){try{return await fn()}catch(e){if(e instanceof TransferError)return json({error:e.message},e.status);return json({error:'Storage transfer unavailable. Retry this transfer.'},503)}}
// Every request rechecks the worker, owner, attempt and active lease. No caller URLs or object keys are accepted.
export async function GET(req:Request){return handle(async()=>{
 const {db,job,client,Bucket}=await context(req),q=new URL(req.url).searchParams
 const offset=Number(q.get('offset')),length=Number(q.get('length'))
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<1||length>PART)throw new TransferError('Invalid download range.')
 const video=(await db.query("select object_key,byte_size from match_video_uploads where id=$1 and owner_user_id=$2 and status='ready'",[job.video_id,job.owner_user_id])).rows[0]
 if(!video||offset+length>Number(video.byte_size))throw new TransferError('Video or range unavailable.',409)
 const r=await client.send(new GetObjectCommand({Bucket,Key:video.object_key,Range:`bytes=${offset}-${offset+length-1}`}))
 const body=await r.Body!.transformToByteArray();if(body.length!==length)throw new TransferError('Incomplete source range.',503)
 return new Response(new Uint8Array(body).buffer,{status:206,headers:{'Content-Type':'application/octet-stream','Content-Length':String(length),'Cache-Control':'no-store'}})
})}
export async function PUT(req:Request){return handle(async()=>{
 const {job,client,Bucket}=await context(req),q=new URL(req.url).searchParams,t=q.has('ticket')?readTicket(q.get('ticket'),job):null
 const dest=target(job,t?.file??q.get('file'))
 const body=await bytes(req,Math.min(PART,dest.max))
 if(t){const n=Number(q.get('part')),count=Math.ceil(t.size/PART)
  if(!Number.isSafeInteger(n)||n<1||n>count||body.length!==Math.min(PART,t.size-(n-1)*PART))throw new TransferError('Invalid part number or size.')
  const r=await client.send(new UploadPartCommand({Bucket,Key:dest.Key,UploadId:t.uploadId,PartNumber:n,Body:body,ContentLength:body.length}));return json({etag:r.ETag})
 }
 await client.send(new PutObjectCommand({Bucket,Key:dest.Key,Body:body,ContentLength:body.length,ContentType:dest.type}));return json({ok:true})
})}
export async function POST(req:Request){return handle(async()=>{
 const {job,client,Bucket}=await context(req);let b;try{b=await jobBody(req,100000)}catch{throw new TransferError('Invalid request.')}
 if(b.action==='begin'){
  const dest=target(job,b.file)
  if(!Number.isSafeInteger(b.size)||b.size<=PART||b.size>dest.max)throw new TransferError('Invalid transfer size.')
  const r=await client.send(new CreateMultipartUploadCommand({Bucket,Key:dest.Key,ContentType:dest.type}))
  return json({ticket:ticket({job:job.id,attempt:job.attempt_id,file:b.file,size:b.size,uploadId:r.UploadId,expires:Date.now()+3600000}),partSize:PART})
 }
 const t=readTicket(b.ticket,job),dest=target(job,t.file)
 if(b.action==='abort'){await client.send(new AbortMultipartUploadCommand({Bucket,Key:dest.Key,UploadId:t.uploadId}));return json({ok:true})}
 if(b.action!=='complete'||!Array.isArray(b.parts)||b.parts.length!==Math.ceil(t.size/PART)||b.parts.some((p:any,i:number)=>p.part!==i+1||typeof p.etag!=='string'||p.etag.length>200))throw new TransferError('Invalid completed parts.')
 try{await client.send(new CompleteMultipartUploadCommand({Bucket,Key:dest.Key,UploadId:t.uploadId,MultipartUpload:{Parts:b.parts.map((p:any)=>({PartNumber:p.part,ETag:p.etag}))}}))}
 catch(e){if((e as {name?:string}).name!=='NoSuchUpload')throw e} // A completion response may have been lost; verify the finished object.
 const h=await client.send(new HeadObjectCommand({Bucket,Key:dest.Key}));if(h.ContentLength!==t.size)throw new TransferError('Result upload incomplete.',409)
 return json({ok:true})
})}
