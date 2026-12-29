import { createPublicKey, verify } from 'node:crypto'
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { videoStorage } from '@/lib/match-video-storage'
import { reviewedReleases, type Release } from './reviewed-releases'

// Offline operator approval only. The status publisher and browser have no signing key.
const key = createPublicKey({ format: 'der', type:'spki', key: Buffer.from('MCowBQYDK2VwAyEAoBo+jWucMUudXITEO4Y23HL5s0pttNBUg1EVfxOHhwg=','base64') })
const prefix = 'scouting-research/1.4/office-approved/v1/'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const hash = /^[a-f0-9]{64}$/
export type Approval = {
  scope: 'admin.padellabs.tech/ultra-1.4/regular-and-season'
  expires: number
  release: Release
  contacts: number
  quality: number
  placements: number
  roster: string[]
  totals: number[][]
  score: string
}
export function decodeApproval(raw: string, now?: number): Approval | null {
  if (Buffer.byteLength(raw)>65536) return null
  try {
    const { message, signature } = JSON.parse(raw)
    if (typeof message!=='string' || typeof signature!=='string' ||
      !verify(null, Buffer.from(message), key, Buffer.from(signature, 'base64url'))) return null
    const a:Approval=JSON.parse(message), r=a.release
    if(a.scope!=='admin.padellabs.tech/ultra-1.4/regular-and-season' ||
      !Number.isSafeInteger(a.expires) || (now!==undefined && (a.expires<=now || a.expires>now+86400000)) ||
      ![r.match,r.video,r.job].every(v=>uuid.test(v)) || reviewedReleases.some(v=>v.match===r.match) ||
      ![r.digest,r.freeze,r.source,r.etagHash,r.setup,r.manifest].every(v=>hash.test(v)) ||
      ![r.points,r.bytes,r.revision,a.contacts].every(n=>Number.isSafeInteger(n)&&n>0) ||
      !Array.isArray(r.obscured) || new Set(r.obscured).size!==r.obscured.length ||
      !r.obscured.every(n=>Number.isInteger(n)&&n>=1&&n<=r.points) ||
      !Array.isArray(a.roster) || a.roster.length!==4 || new Set(a.roster).size!==4 ||
      !a.roster.every(v=>uuid.test(v)) || ![0,2].some(i=>['978d1b86-c53f-490f-88ce-bbe1be682228','c95d2602-fb24-4b4b-9c60-40a0950a4eae'].every(id=>a.roster.slice(i,i+2).includes(id)))) return null
    return a
  } catch { return null }
}
export async function activeApproval(id:string) {
  if (!uuid.test(id)) return null
  const {client,Bucket}=videoStorage()
  try {
    const res=await client.send(new GetObjectCommand({Bucket,Key:prefix+id+'.json'}))
    if(!res.Body || !res.ContentLength || res.ContentLength>65536) throw Error('Invalid release receipt')
    const a=decodeApproval(await res.Body.transformToString())
    if(a?.release.match!==id) throw Error('Receipt does not match the requested report')
    return a
  } catch(e) {
    if((e as {name?:string}).name==='NoSuchKey'||(e as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode===404)return null
    throw e
  }
}

// Only exact signed records are read back. A filename can never grant season credit.
export async function officeMatchIds() {
  const {client,Bucket}=videoStorage()
  const res=await client.send(new ListObjectsV2Command({Bucket,Prefix:prefix,MaxKeys:1000}))
  if(res.IsTruncated)throw Error('Release index too large')
  return (res.Contents??[]).flatMap(({Key})=>{
    const id=Key?.slice(prefix.length,-5)
    return id && uuid.test(id) && Key===prefix+id+'.json' && !reviewedReleases.some(r=>r.match===id)?[id]:[]
  })
}

export async function commitApproval(raw:string, a:Approval) {
  const id=a.release.match
  const {client,Bucket}=videoStorage()
  try {
    await client.send(new PutObjectCommand({Bucket,Key:prefix+id+'.json',Body:raw,
      ContentType:'application/json',IfNoneMatch:'*'}))
  } catch(e) {
    if((e as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode!==412)throw e
  }
  const stored=await activeApproval(id)
  if(!stored || JSON.stringify(stored)!==JSON.stringify(a)) throw Error('Conflicting publication')
}
