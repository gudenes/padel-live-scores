import 'server-only'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises'
import path from 'node:path'
import {movementSeries,type TrackRow} from '../movement-series'
import {motionSeries} from '../movement-efforts'
import {parseMovementChunk} from '../movement-artifact'
import {videoStorage} from '@/lib/match-video-storage'
import {GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3'
const VERSION=1
const jobs=new Map<string,Promise<void>>()
const errors=new Map<string,number>()
const progress=new Map<string,number>()
// Production artifacts are revision-keyed in private R2; access is checked by the caller.
export async function materializedMovement(job:{id:string;updated_at:unknown},viewer:any,readChunk:(name:string)=>Promise<any>){
 const production=process.env.NODE_ENV==='production'
 const key=createHash('sha256').update(JSON.stringify([VERSION,job.id,job.updated_at,viewer])).digest('hex')
 const dir=path.join(process.cwd(),'.local','hub-movement'),file=path.join(dir,key+'.json')
 const objectKey='hub-movement/v1/'+key+'.json'
 if(production){
  const {client,Bucket}=videoStorage()
  try{
   const object=await client.send(new GetObjectCommand({Bucket,Key:objectKey}),{abortSignal:AbortSignal.timeout(15000)})
   if(!object.Body||!object.ContentLength||object.ContentLength>64_000_000)throw Error('Invalid saved movement')
   return JSON.parse(await object.Body.transformToString())
  }catch(e:any){if(e.name!=='NoSuchKey'&&e.$metadata?.httpStatusCode!==404)throw e}
 }else{
  try{return JSON.parse(await readFile(file,'utf8'))}catch(e:any){if(e.code!=='ENOENT')throw e}
 }
 if((errors.get(key)??0)>Date.now())return {unavailable:true,version:VERSION}
 errors.delete(key)
 if(!jobs.has(key)){
  const work=(async()=>{
   // Preserve completed downloads across a short-lived grant expiring or a network retry.
   const chunkDir=path.join(dir,key);await mkdir(chunkDir,{recursive:true,mode:0o700})
   const cachedChunk=async(name:string)=>{
    const target=path.join(chunkDir,name)
    try{return JSON.parse(await readFile(target,'utf8'))}catch(e:any){if(e.code!=='ENOENT')throw e}
    const chunk=await readChunk(name),json=JSON.stringify(chunk)
    if(Buffer.byteLength(json)>24*1024*1024)throw Error('Movement chunk exceeds limit')
    await writeFile(target+'.tmp',json,{mode:0o600});await rename(target+'.tmp',target);return chunk
   }
   const rows:TrackRow[]=[];const first=Math.floor(viewer.manifest.start/60),last=Math.ceil(viewer.manifest.end/60)
   const keys=viewer.manifest.players.map((p:any)=>p.key)
   const published=viewer.manifest.movement?.version===VERSION
   const saved:any={version:VERSION,data:{},motion:{}}
   for(const key of keys){saved.data[key]=[];saved.motion[key]=[]}
   progress.set(key,0)
   for(let i=first;i<last;i+=6){
    const chunks=await Promise.all(Array.from({length:Math.min(6,last-i)},(_,n)=>cachedChunk((published?'movement-':'')+String(i+n).padStart(3,'0')+'.json')))
    for(const chunk of chunks){
     if(published){const parsed=parseMovementChunk(chunk,keys);for(const k of keys){saved.data[k].push(...parsed.data[k]);saved.motion[k].push(...parsed.motion[k])}}
     else{if(!Array.isArray(chunk.rows))throw Error('Invalid tracking');rows.push(...chunk.rows)}
    }
    progress.set(key,Math.round((Math.min(i+6,last)-first)/(last-first)*95))
   }
   const result=published?saved:{version:VERSION,data:movementSeries(rows,keys),motion:motionSeries(rows,keys)}
   const json=JSON.stringify(result);if(Buffer.byteLength(json)>64_000_000)throw Error('Movement artifact exceeds limit')
   if(production){
    const {client,Bucket}=videoStorage()
    await client.send(new PutObjectCommand({Bucket,Key:objectKey,Body:json,ContentType:'application/json'}),{abortSignal:AbortSignal.timeout(20000)})
   }else{
    await mkdir(dir,{recursive:true,mode:0o700});const tmp=file+'.tmp';await writeFile(tmp,json,{mode:0o600});await rename(tmp,file)
   }
  })().catch((error)=>{console.warn('Movement preparation failed',error?.name,error?.$metadata?.httpStatusCode??'',String(error?.message??'').startsWith('Invalid')?error.message:'');errors.set(key,Date.now()+5000)}).finally(()=>{jobs.delete(key);progress.delete(key)})
  jobs.set(key,work)
 }
 return {pending:true,version:VERSION,progress:progress.get(key)??0}
}
