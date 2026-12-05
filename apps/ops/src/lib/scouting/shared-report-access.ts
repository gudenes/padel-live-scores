import 'server-only'
import {NextRequest} from 'next/server'
import {pgPool} from '@/lib/db'
import {shareTokenHash,validShareToken} from './share-token'
import {visitorCookie} from './share-verification'
import {videoUuid} from './match-video'

export type ShareMatchKind='canonical'|'manual'
type ShareRow={match_id:string;snapshot?:{matchKind?:unknown};access_expires_at?:string|Date}
type Database=Pick<ReturnType<typeof pgPool>,'query'>

/** Old snapshots did not record their namespace. Never guess when IDs collide. */
export async function resolveShareMatchKind(row:ShareRow,db:Database=pgPool()):Promise<ShareMatchKind|null>{
 if(!videoUuid.test(row.match_id))return null
 const kind=row.snapshot?.matchKind
 if(kind==='canonical'||kind==='manual')return kind
 if(kind!=null)return null
 const {rows}=await db.query('select exists(select 1 from public.operator_manual_scouting_matches where id=$1) as manual,exists(select 1 from public.matches where id=$1) as canonical',[row.match_id])
 const match=rows[0]
 if(!match||!!match.manual===!!match.canonical)return null
 return match.manual?'manual':'canonical'
}

export const sharedDataHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
export const sharedDataJson=(value:unknown,status=200)=>Response.json(value,{status,headers:sharedDataHeaders})
export const sharedReportDataBase=(token:string)=>`${token.length===22?'/s/':'/shared/report/'}${token}/data`

/** Every resource request rechecks both revocation and this report's verified visitor. */
export async function sharedReportAccess(req:Request,token:string){
 if(!validShareToken(token))return {error:sharedDataJson({error:'This link is unavailable.'},404)}
 // Next proxies route requests; cloning that proxy breaks native Request internals.
 const hash=shareTokenHash(token),session=new NextRequest(req.url,{headers:req.headers}).cookies.get(visitorCookie(hash))?.value
 if(!session||!validShareToken(session))return {error:sharedDataJson({error:'Verify your email to review this match.'},401)}
 const db=pgPool()
 const {rows}=await db.query(`select s.match_id,s.snapshot,least(s.expires_at,v.expires_at) as access_expires_at
  from scouting_report_shares s join report_share_visitors v on v.share_hash=s.token_hash
  where s.token_hash=$1 and v.session_hash=$2 and s.revoked_at is null and s.expires_at>now() and v.expires_at>now()`,[hash,shareTokenHash(session)])
 const row:ShareRow|undefined=rows[0]
 if(!row)return {error:sharedDataJson({error:'This report session expired or the link is unavailable. Reopen the report to continue.'},401)}
 const kind=await resolveShareMatchKind(row,db)
 if(!kind)return {error:sharedDataJson({error:'Match not found.'},404)}
 return {db,matchId:row.match_id,kind,base:sharedReportDataBase(token),expiresAt:row.access_expires_at?new Date(row.access_expires_at).getTime():Date.now()}
}
