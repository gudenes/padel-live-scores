import { isDeepStrictEqual as same } from 'node:util'
import { pgPool } from '@/lib/db'
import type { Approval } from './office-publication'
import { verifyReviewedRelease, provisionalReport } from './provisional-report'
import { projectReviewedSeason, reviewedSeasonRow } from './intelligence/reviewed-season'
import { convertSession, pairKey } from './intelligence/model'
import { directory } from './intelligence/directory'
import { directoryExtras } from './intelligence/directory-extras'
import { originalReceiptQuality } from './data-quality'
import { savedReport } from './saved-report'
import { reportView } from './report-view'
import { replayPoints } from './video-review'
import { loadResearch } from '../lab-vision/ultra/research'

export async function officeCheck(a: Approval, live: boolean) {
  const r=a.release, id=r.match
  const {rows}=await pgPool().query(`select m.id,false as manual,false as scouted,m.scheduled_at::text as date,
    t.name as tournament,m.round,m.status,m.winner_pair as winner,
    array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id] as "playerIds",
    (select string_agg(s.pair1_games::text||'–'||s.pair2_games::text,'  ' order by s.set_number)
       from public.sets s where s.match_id=m.id) as score
    from public.matches m join public.tournaments t on t.id=m.tournament_id where m.id=$1`,[id])
  const m=rows[0]
  if(rows.length!==1 || !same(m.playerIds,a.roster) || m.score!==a.score || m.status!=='finished' ||
    !m.date?.startsWith('2026-') || ![1,2].includes(m.winner)) return null
  const archive=await loadResearch(id)
  if(!archive || archive.s.digest!==r.digest || archive.s.contacts!==a.contacts) return null
  const pub=live?await provisionalReport(id,null):await verifyReviewedRelease(r)
  if(!pub||pub.digest!==r.digest)return null
  const {session}=pub.initialReport, evidence=pub.details.evidence, c=evidence.coverage
  if(!c || c.total!==r.points || c.rows[1].known!==a.contacts || c.rows[3].known!==a.placements ||
    !c.recording?.seconds || originalReceiptQuality({points:c.total,rows:c.rows},evidence).score!==a.quality) return null
  const view=reportView(savedReport(session,'video'),{meta:{duration:null,round:m.round,category:null,
    tournament:m.tournament,scheduled_at:m.date},avatars:{},pbp:[],players:session.players})
  const pts=replayPoints(view.scopes.all.points,view.scopes.all.taps)
  if(!view.finished || view.processedVideoId!==r.video || pts.length!==r.points ||
    !pts.every((p,i)=>{const v=archive.c.points[i];return p.number===i+1 && p.start===v.start &&
      p.end===v.end && p.outcome===v.outcome}))return null
  const row=live?await reviewedSeasonRow(id,rows,[]):projectReviewedSeason(m,pub)
  if(!row)return null
  const item=convertSession(row,new Map())
  if(!item?.tactics||item.partial||item.points.length!==r.points||item.score!==m.score||item.winner!==(m.winner===1?'a':'b'))return null
  const data={matches:[item],history:rows,people:item.players,excluded:0}
  const players=directory(data,'2026',false), pairs=directory(data,'2026',true)
  const totals=a.roster.map(player=>{
    const s=players.summaries.get(player)
    return s?.matches===1&&s.points===r.points?[s.winners,directoryExtras([item],player).forced,s.unforced]:null
  })
  if(!same(totals,a.totals))return null
  for(const i of [0,2]){
    const s=pairs.summaries.get(pairKey(a.roster.slice(i,i+2)))
    if(s?.matches!==1||s.points!==r.points||s.wins!==(i===2*(m.winner-1)?1:0))return null
  }
  const placements=item.tactics.reduce((n,t)=>n+t.placement.t+t.placement.middle+t.placement.wide,0)
  if(placements!==a.placements)return null
  return {id,digest:r.digest,points:pts.length,contacts:a.contacts,quality:a.quality,placements,
    score:m.score,totals,revision:r.revision,video:r.video,job:r.job,season:live,report:'/scouting/'+id+'/report'}
}
