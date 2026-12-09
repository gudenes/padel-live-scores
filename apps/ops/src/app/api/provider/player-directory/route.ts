import {createHmac, timingSafeEqual} from 'node:crypto'
import {pgPool} from '@/lib/db'

const headers = {'Cache-Control':'private, no-store'}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const pageSize = 20
const fields = `id, coalesce(nullif(display_name,''),name) AS name, name AS "fullName", country, ranking AS rank,
  coalesce(nullif(btrim(avatar_url),''),nullif(btrim(photo_url),'')) AS avatar`
const order = ' ORDER BY ranking ASC NULLS LAST, name ASC, id ASC'

function error(status:number, message:string) {
  return Response.json({error:message},{status,headers})
}

export async function POST(request:Request) {
  const secret = process.env.HUB_DIRECTORY_SECRET
  if (!secret || secret.length<32) return error(503,'Directory unavailable.')
  const signature = request.headers.get('X-Hub-Signature') ?? ''
  if (!/^[0-9a-f]{64}$/.test(signature)) return error(401,'Unauthorized.')
  const reader = request.body?.getReader()
  if (!reader) return error(400,'Missing request.')
  const chunks:Uint8Array[] = []
  let size = 0
  while (true) {
    const {value,done} = await reader.read()
    if (done) break
    size += value.byteLength
    if (size>4096) {await reader.cancel(); return error(413,'Request too large.')}
    chunks.push(value)
  }
  const bytes = Buffer.concat(chunks)
  const expected = createHmac('sha256',secret).update(bytes).digest()
  if (!timingSafeEqual(expected,Buffer.from(signature,'hex'))) return error(401,'Unauthorized.')
  let body
  try {body=JSON.parse(bytes.toString('utf8'))} catch {return error(400,'Invalid request.')}
  const now = Math.floor(Date.now()/1000)
  if (body?.aud!=='padellabs-admin-player-directory' || !Number.isInteger(body.iat) ||
      !Number.isInteger(body.exp) || body.iat>now+3 || body.exp<=now || body.exp<=body.iat ||
      body.exp-body.iat>20 || typeof body.nonce!=='string' || !uuid.test(body.nonce)) return error(401,'Unauthorized.')
  try {
    if ('ids' in body) {
      if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length>12 ||
          body.ids.some((id:unknown)=>typeof id!=='string' || !uuid.test(id))) return error(400,'Invalid player IDs.')
      const {rows}=await pgPool().query('SELECT '+fields+' FROM public.players WHERE id=ANY($1::uuid[])'+order,[body.ids])
      return Response.json({players:rows},{headers})
    }
    const {query,page} = body
    if (typeof query!=='string' || query.length>80 || !Number.isInteger(page) || page<1 || page>100000) {
      return error(400,'Invalid directory search.')
    }
    // Search both spellings used by Admin. strpos treats %, _ and punctuation as literal input.
    const normalized = query.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    const {rows}=await pgPool().query(
      'SELECT '+fields+" FROM public.players WHERE $1='' OR strpos(translate(lower(name),'áéíóúüñç','aeiouunc'),$1)>0 "+
      "OR strpos(translate(lower(display_name),'áéíóúüñç','aeiouunc'),$1)>0"+order+' LIMIT $2 OFFSET $3',
      [normalized,pageSize+1,(page-1)*pageSize])
    return Response.json({players:rows.slice(0,pageSize),page,more:rows.length>pageSize},{headers})
  } catch {
    return error(503,'Directory unavailable.')
  }
}
