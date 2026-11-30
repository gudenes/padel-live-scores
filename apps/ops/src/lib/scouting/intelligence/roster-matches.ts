import 'server-only'
import {pgPool} from '@/lib/db'
import type {ProviderScope} from './provider-scope'

// Resolve canonical participation from the database, never from caller-supplied match IDs.
// Only saved scouting is added automatically; existing explicit grants remain supported.
export async function rosterMatches(scope:ProviderScope){
 const ids=scope.players.map(p=>p.id)
 const rows=(await pgPool().query(`select m.id,
 array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id] as players
 from matches m
 where array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id] && $1::uuid[]
 and (exists(select 1 from operator_video_scouting_sessions s where s.match_id=m.id)
 or exists(select 1 from operator_scouting_sessions s where s.match_id=m.id))
 order by m.id limit 501`,[ids])).rows as {id:string;players:(string|null)[]}[]
 const players=ids.map(id=>({id,matches:rows.filter(m=>m.players.includes(id)).map(m=>m.id)}))
 if(players.reduce((n,p)=>n+p.matches.length,0)>500)throw Error('Roster scope exceeds pilot limit')
 return players
}
