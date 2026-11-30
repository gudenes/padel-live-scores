import type {ShotEvent} from '../lab-vision/shot-map';

type Rally={id:string;forcedBy?:number|null};
/** Quick filters own the rally scope; only the relevant contacts are plotted. */
export function filterMappedShots(events:ShotEvent[],rallies:Rally[],players:{id:string}[],player:string,outcomes:string[],shots:string[]){
 const allowed=new Map(rallies.map(p=>[p.id,p]));
 const selectedPlayer=player==='all'?null:players[Number(player)]?.id;
 const creators=new Map<string,ShotEvent>();
 if(outcomes.includes('created'))for(const e of events){
  const rally=allowed.get(e.rallyId),creator=rally?.forcedBy;
  if(creator==null||e.rallyOutcome!=='forced'||e.outcome!=='rally'||e.playerId!==players[creator]?.id||e.touchIndex===null)continue;
  const previous=creators.get(e.rallyId);
  if(!previous||e.touchIndex>previous.touchIndex!)creators.set(e.rallyId,e);
 }
 return events.filter(e=>{
  if(!allowed.has(e.rallyId)||selectedPlayer&&e.playerId!==selectedPlayer)return false;
  const created=outcomes.includes('created')&&creators.get(e.rallyId)===e;
  if(outcomes.length&&!outcomes.includes(e.outcome)&&!created)return false;
  // The existing Shot filter describes the ending stroke, not every touch.
  if(shots.length&&!created&&(e.outcome==='rally'||!shots.includes(e.shotType)))return false;
  return true;
 });
}
