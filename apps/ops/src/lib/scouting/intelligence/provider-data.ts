import 'server-only'
import { selectEditions } from '../approved-match-details'
import {pgPool} from '@/lib/db'
import {convertSession,type Person,type SessionRow} from './model'
import type {HistoryMatch} from './data'
import type {ProviderScope} from './provider-scope'
import {countryRanking} from './country-ranking'
import {playerSummaries} from './player-summaries'

// No global intelligence cache/loader. Never load private sessions outside signed grants.
export async function providerSummaries(scope:ProviderScope){
 const db=pgPool(),ids=scope.players.map(p=>p.id),grants=[...new Set(scope.players.flatMap(p=>p.matches))]
 const people=(await db.query(`select id,coalesce(nullif(display_name,''),name) as name,country,ranking,avatar_url,category,hand,side,height,birthplace,birthdate::text from players where id=ANY($1::uuid[])`,[ids])).rows as Person[]
 if(people.length!==ids.length)throw Error('Unavailable player')
 const history=(await db.query(`select m.id,false as manual,m.scheduled_at::text as date,coalesce(t.name,'Tournament match') as tournament,m.tournament_id as "tournamentId",t.level,t.country as "tournamentCountry",m.round,m.status,m.duration,m.court,m.winner_pair as winner,
 array[p1.country,p2.country,p3.country,p4.country] as countries,
 array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id] as "playerIds",
 array[coalesce(p1.display_name,p1.name,m.pair1_player1_name),coalesce(p2.display_name,p2.name,m.pair1_player2_name),coalesce(p3.display_name,p3.name,m.pair2_player1_name),coalesce(p4.display_name,p4.name,m.pair2_player2_name)] as names,
 coalesce((select string_agg(s.pair1_games::text||'–'||s.pair2_games::text,'  ' order by s.set_number) from sets s where s.match_id=m.id and s.pair1_games is not null and s.pair2_games is not null),'') as score
 from matches m left join tournaments t on t.id=m.tournament_id
 left join players p1 on p1.id=m.pair1_player1_id left join players p2 on p2.id=m.pair1_player2_id
 left join players p3 on p3.id=m.pair2_player1_id left join players p4 on p4.id=m.pair2_player2_id
 where m.scheduled_at >= $2::date and m.scheduled_at < $3::date
 and (m.pair1_player1_id=ANY($1::uuid[]) or m.pair1_player2_id=ANY($1::uuid[]) or m.pair2_player1_id=ANY($1::uuid[]) or m.pair2_player2_id=ANY($1::uuid[]))
 order by m.scheduled_at desc,m.id limit 5001`,[ids,`${scope.year}-01-01`,`${Number(scope.year)+1}-01-01`])).rows as HistoryMatch[]
 if(history.length>5000)throw Error('Season coverage exceeds bounded query')
 const eligible=grants.filter(id=>history.some(m=>m.id===id))
 const rows=eligible.length?(await db.query(`select v.match_id,v.document,v.players,v.revision,v.updated_at,'video' as source,false as manual,m.scheduled_at::text as date,t.name as tournament,m.round
 from operator_video_scouting_sessions v join matches m on m.id=v.match_id left join tournaments t on t.id=m.tournament_id where v.match_id=ANY($1::uuid[])
 union all select v.match_id,v.document,v.players,v.revision,v.updated_at,'admin' as source,false as manual,m.scheduled_at::text as date,t.name as tournament,m.round
 from operator_scouting_sessions v join matches m on m.id=v.match_id left join tournaments t on t.id=m.tournament_id where v.match_id=ANY($1::uuid[]) and not exists(select 1 from operator_video_scouting_sessions x where x.match_id=v.match_id)`,[eligible])).rows as SessionRow[]:[]
 const rankPeers=(await db.query(`select id,country,category,ranking,avatar_url,name from players where upper(trim(country))=ANY($1::text[]) and category=ANY($2::text[]) and ranking>0`,[[...new Set(people.map(p=>p.country?.trim().toUpperCase()).filter(Boolean))],[...new Set(people.map(p=>p.category).filter(Boolean))]])).rows as Person[]
 const map=new Map(people.map(p=>[p.id,p]))
 await selectEditions(rows)
 const matches=rows.flatMap(row=>{try{const m=convertSession(row,map);return m?[m]:[]}catch{return []}})
 return scope.players.map(p=>{
  const selected=matches.filter(m=>p.matches.includes(m.id))
  const selectedHistory=history.filter(m=>m.playerIds.includes(p.id)).map(m=>({...m,scouted:selected.some(s=>s.id===m.id)}))
  const summary=playerSummaries({people,matches:selected,history:selectedHistory},[p.id],scope.year)[0]
  return {...summary,partnerAvatar:rankPeers.find(person=>person.id===summary.partnerId)?.avatar_url??null,countryRanking:countryRanking(people.find(person=>person.id===p.id)!,rankPeers),sourceKind:'admin-live',scouting:{...summary.scouting,sourceKind:'admin-live'},coverage:'Team roster and explicit match access · canonical matches only'}
 })
}
