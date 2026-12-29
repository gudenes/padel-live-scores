import { isDeepStrictEqual as same } from 'node:util'
import { activeApproval, commitApproval, decodeApproval } from '@/lib/scouting/office-publication'
import { officeCheck } from '@/lib/scouting/office-check'
import { cache, invalidateIntelligence } from '@/lib/scouting/intelligence/cache'

export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store'}
const error=(status:number)=>new Response(null,{status,headers})

// The only input is a short-lived signed grant. Office heartbeat keys,
// ordinary assignments and unsigned client payloads cannot authorize writes.
export async function POST(request:Request) {
  const mode=request.headers.get('x-office-mode')
  if(mode!=='preview'&&mode!=='commit')return error(400)
  const size=Number(request.headers.get('content-length'))
  if(!Number.isInteger(size)||size<=0||size>65536||request.headers.get('content-type')!=='application/json')return error(400)
  const raw=await request.text()
  const a=decodeApproval(raw,Date.now())
  if(!a)return error(403)
  try {
    const prior=await activeApproval(a.release.match)
    if(prior&&!same(prior,a))return error(409)
    if(!prior){
      const preview=await officeCheck(a,false)
      if(!preview)return error(409)
      if(mode==='preview')return Response.json(preview,{headers})
      if(Date.now()>=a.expires)return error(403)
      await commitApproval(raw,a)
    }
    if(mode==='commit'){
      cache.stamp=undefined
      invalidateIntelligence()
    }
    const result=await officeCheck(a,true)
    if(!result)return error(409)
    return Response.json(result,{headers})
  } catch { return error(503) }
}
