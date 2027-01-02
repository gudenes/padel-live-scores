import type {Pool} from 'pg'
import {projectPredicate,type ProjectDefinition} from './rules'
import {savedReport} from '../saved-report'
import type {MatchCardRow} from '@/app/(scouting)/scouting/MatchCard'
import type {CompactScoutingSummary} from '@/app/(scouting)/scouting/CompactMatchCard'
import {parseListFilters,matchesListFilters,defaultListFilters,type ProjectListFilters} from './list-filters'
import {matchDurationMinutes} from '../match-duration'
export const PROJECT_PAGE_SIZE=defaultListFilters.pageSize
export const progressLabels={not_started:'Not started',in_progress:'In progress',completed:'Completed',needs_review:'Needs review'} as const
export type ProjectStatus=keyof typeof progressLabels
export type ProjectCounts={excludedRetirements?:number;total:number;completed:number;in_progress:number;not_started:number;needs_review:number}
export type ProjectMatch={id:string;tournament:string;round:string|null;date:string|null;matchStatus:string;players:{id:string|null;name:string}[];status:ProjectStatus;source:string|null;card:MatchCardRow;summary:CompactScoutingSummary}
export type ProjectResults={counts:ProjectCounts;matches:ProjectMatch[];page:number;pages:number;filteredTotal:number;pageSize:number}
export function membershipQuery(definition:ProjectDefinition){
 const predicate=projectPredicate(definition)
 return {text:`select m.id,m.status::text as match_status,m.round,m.duration,m.scheduled_at,v.score->>'phase' as phase,v.score->'sets' as scout_sets,
 case when v.match_id is not null then 'video' when a.match_id is not null then 'admin' else null end as source
 from public.matches m left join public.tournaments t on t.id=m.tournament_id
 left join public.operator_video_scouting_sessions v on v.match_id=m.id
 left join public.operator_scouting_sessions a on a.match_id=m.id and v.match_id is null
 -- These entries advance/cancel a draw without a match to scout. Retirements can contain play.
 where coalesce(m.status::text,'') not in ('bye','walkover','cancelled','canceled')
 and ${predicate.sql} order by m.scheduled_at desc nulls last,m.id`,values:predicate.values}
}
export async function projectProgress(db:Pick<Pool,'query'>,definition:ProjectDefinition){
 const q=membershipQuery(definition)
 const allRows=(await db.query<{id:string;match_status:string|null;phase:string|null;source:string|null;round:string|null;duration:string|null;scheduled_at:string|null;scout_sets:{a:number;b:number}[]|null}>(q.text,q.values)).rows
 // Waive only the named unscouted retirement. Any later scout restores it.
 const rows=definition.excludeRetiredMatchId?allRows.filter(r=>r.id!==definition.excludeRetiredMatchId||r.match_status!=='retired'||r.source):allRows
 const legacySets=new Map<string,{a:number;b:number}[]>()
 const states=new Map<string,ProjectStatus>(rows.map(r=>[r.id,!r.source?'not_started':r.phase==='finished'?'completed':'in_progress']))
 // Legacy sessions have no cached score. Replay only those sessions, never all video documents.
 const legacy=rows.filter(r=>r.source==='admin').map(r=>r.id)
 if(legacy.length){
  const sessions=await db.query('select match_id,document,players,revision,updated_at from public.operator_scouting_sessions where match_id=any($1::uuid[])',[legacy])
  for(const id of legacy)states.set(id,'needs_review')
  for(const s of sessions.rows){try{const score=savedReport(s,'admin').model.score;states.set(s.match_id,score.phase==='finished'?'completed':'in_progress');legacySets.set(s.match_id,score.sets)}catch{states.set(s.match_id,'needs_review')}}
 }
 const counts:ProjectCounts={total:rows.length,completed:0,in_progress:0,not_started:0,needs_review:0}
 if(allRows.length!==rows.length)counts.excludedRetirements=allRows.length-rows.length
 for(const s of states.values())counts[s]++
 return {counts,rows,states,legacySets}
}
export async function loadProjectResults(db:Pick<Pool,'query'>,definition:ProjectDefinition,page=1,status:ProjectStatus|''='',options:ProjectListFilters=defaultListFilters):Promise<ProjectResults>{
 const filters=parseListFilters(options)
 const {rows,states,legacySets,counts}=await projectProgress(db,definition)
 const filtered=rows.filter(r=>(!status||states.get(r.id)===status)&&matchesListFilters(r,filters))
 if(filters.sort==='oldest')filtered.sort((a,b)=>(a.scheduled_at?new Date(a.scheduled_at).getTime():Infinity)-(b.scheduled_at?new Date(b.scheduled_at).getTime():Infinity)||a.id.localeCompare(b.id))
 if(filters.sort==='longest'||filters.sort==='shortest')filtered.sort((a,b)=>{const x=matchDurationMinutes(a.duration),y=matchDurationMinutes(b.duration);return x===null?(y===null?0:1):y===null?-1:(filters.sort==='longest'?y-x:x-y)})
 const pages=Math.max(1,Math.ceil(filtered.length/filters.pageSize))
 page=Math.max(1,Math.min(pages,Math.floor(page)||1))
 const ids=filtered.slice((page-1)*filters.pageSize,page*filters.pageSize).map(r=>r.id)
 if(!ids.length)return {counts,matches:[],page,pages,filteredTotal:filtered.length,pageSize:filters.pageSize}
 const result=await db.query(`select m.id,m.tournament_id,m.category,m.duration,coalesce(t.name,'Tournament') as tournament,m.round,m.scheduled_at as date,m.status::text as "matchStatus",
 (select jsonb_agg(jsonb_build_object('id',slot.id,'name',coalesce(p.name,slot.name,'Player TBC'),'avatar_url',p.avatar_url,'country',p.country,'ranking',p.ranking) order by slot.n)
  from unnest(array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id],array[m.pair1_player1_name,m.pair1_player2_name,m.pair2_player1_name,m.pair2_player2_name]) with ordinality as slot(id,name,n)
  left join public.players p on p.id=slot.id) as players,
 (select jsonb_agg(jsonb_build_object('a',st.pair1_games,'b',st.pair2_games) order by st.set_number) from public.sets st where st.match_id=m.id) as official_sets
 from public.matches m left join public.tournaments t on t.id=m.tournament_id where m.id=any($1::uuid[]) order by array_position($1::uuid[],m.id)`,[ids])
 const metadata=new Map(rows.map(r=>[r.id,r]))
 return {counts,matches:result.rows.map(r=>{
  const meta=metadata.get(r.id)!,status=states.get(r.id)!
  const card:MatchCardRow={kind:'match',match_id:r.id,has_scouting:!!meta.source,source:meta.source==='admin'?'admin':'video',document:null,revision:0,updated_at:'',players:r.players,official_sets:r.official_sets??[],tournament_id:r.tournament_id,tournament_name:r.tournament,round:r.round,category:r.category,match_date:r.date,match_status:r.matchStatus,duration:r.duration,phase:meta.phase??undefined}
  const summary:CompactScoutingSummary=meta.source?{completed:status==='completed',failed:status==='needs_review',sets:legacySets.get(r.id)??(Array.isArray(meta.scout_sets)?meta.scout_sets:[])}:null
  return {...r,status,source:meta.source,card,summary}
 }),page,pages,filteredTotal:filtered.length,pageSize:filters.pageSize}
}
