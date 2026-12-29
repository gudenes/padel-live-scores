import {csvCell as cell} from './csv-cell'
import {isClutchPoint} from './methodology'
import type {ReportView} from './report-view'
import {openingLabels,type Opening} from './opening'
import type {TimelinePoint} from './tracking'
import {DEFAULT_METHODOLOGY,methodologyAnalysis,type ScoringPoint,type MethodologyId} from './methodology'
import {playerEvolution} from './insights'
import {activeEvents,replay,type ScoutDoc} from './model'
export interface ScoutPerson {existingPlayerId?:string;id:string;name:string;avatar_url?:string|null;photo_url?:string|null;country?:string|null;ranking?:number|null}
export function sessionExport(matchId:string,players:ScoutPerson[],revision:number,document:ScoutDoc,methodology:MethodologyId=DEFAULT_METHODOLOGY,scoringPoints?:ScoringPoint[]){
 const summary=replay(document)
 return {schemaVersion:2,exportedAt:new Date().toISOString(),matchId,players,revision,document,activeEventIds:activeEvents(document).map(e=>e.id),summary,playerImpact:methodologyAnalysis(scoringPoints??summary.tracking.timeline,methodology),playerEvolution:playerEvolution(summary.tracking.timeline),definitions:{netActions:'Winners minus unforced errors, forced errors and double faults; equal weights, not Pi rating.',lead:'Cumulative observed points won by pair A minus pair B; not win probability.',duration:'Milliseconds from first serve to point completion, including time between serves. Null means not observed.',history:'Document events include undo actions; summary and timeline contain only active observations.',coverage:'Manually observed data only. Score corrections do not reconstruct earlier points.'}}
}
export function pointsCsv(players:ScoutPerson[],doc:ScoutDoc,selection?:TimelinePoint[],scope?:ReportView['scopes'][string]){
 const rows:unknown[][]=[['point','event_id','ended_at','rally_started_at','duration_ms','server_id','server_name','player_id','player_name','winning_pair','outcome','smash','first_fault_at','double_fault','star_point','break_point_pair','break_converted','set_point_a','set_point_b','match_point_a','match_point_b','sets_before','points_a_before','points_b_before','sets_after','points_a_after','points_b_after','observed_point_lead_a','shot','shot_side','assist_player_id','assist_player_name','outside_court_recovery','smash_recovery','net_cord','forced_by_player_id','forced_by_player_name','net_touch','previous_player_id','previous_player_name','previous_shot','outside_recovery_attempt_player_ids','outside_recovery_attempt_player_names']]
 const points=selection??replay(doc).tracking.timeline
 const keys=points.some(p=>p.opening)?Object.keys(openingLabels) as (keyof Opening)[]:[]
 const hasFailure=points.some(p=>p.returnFailure)
 if(hasFailure)rows[0].push('return_failure')
 rows[0].push(...keys.map(k=>k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase())))
 const complete = new Map(scope?.rallySummary?.completePoints.map(row => [row.id, row]))
 const log = new Map(scope?.contacts.log.map(row => [row.id, row.contacts]))
 if(scope) rows[0].push('clutch','tracked_shots','mean_seconds_between_shots','sequence_assist_player_id','sequence_assist_player_name','shot_sequence_json')
 const details = (p: TimelinePoint) => {
   if(!scope) return []
   const tracked = complete.get(p.id)
   const hits = tracked && log.get(p.id)
   const assistant = tracked?.sequenceAssistBy
   const player = assistant == null ? null : players[assistant]
   const mean = hits && hits.length > 1 ? (hits[hits.length - 1].t! - hits[0].t!) / (hits.length - 1) : null
   const sequence = hits?.map(h => ({player_id: players[h.player].id, shot: h.shot, video_seconds: h.t}))
   return [isClutchPoint(p), hits?.length, mean, player?.id, player?.name, sequence && JSON.stringify(sequence)]
 }
 for(const p of points)rows.push([p.number,p.id,p.at,p.rallyStartedAt,p.durationMs,players[p.server].id,players[p.server].name,p.player===null?null:players[p.player].id,p.player===null?null:players[p.player].name,p.winner,p.outcome,p.smash,p.firstFaultAt,p.outcome==='double_fault',p.star,p.breakPoint,p.breakConverted,p.setPoint.a,p.setPoint.b,p.matchPoint.a,p.matchPoint.b,JSON.stringify(p.before.sets),p.before.currentGame.a,p.before.currentGame.b,JSON.stringify(p.after.sets),p.after.currentGame.a,p.after.currentGame.b,p.lead,p.shot??(p.smash?'smash':null),p.side,p.assistBy===undefined?null:players[p.assistBy].id,p.assistBy===undefined?null:players[p.assistBy].name,p.recovery??false,p.smashRecovery??false,p.netCord,p.forcedBy===undefined?null:players[p.forcedBy].id,p.forcedBy===undefined?null:players[p.forcedBy].name,!!(p.netTouch||p.netCord),p.previousPlayer===undefined?null:players[p.previousPlayer].id,p.previousPlayer===undefined?null:players[p.previousPlayer].name,p.previousShot,(p.outsideRecoveryBy??[]).map(i=>players[i].id).join('|'),(p.outsideRecoveryBy??[]).map(i=>players[i].name).join('|'),...(hasFailure?[p.returnFailure]:[]),...keys.map(k=>p.opening?.[k]??(p.shot==='return'&&k==='returnSide'?p.side:p.shot==='return'&&k==='returnType'?p.returnType:undefined)),...details(p)])
 return rows.map(row=>row.map(cell).join(',')).join('\r\n')
}
