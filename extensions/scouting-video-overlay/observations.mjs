import {shots,returnTypes} from './generated/shots.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message)};
const player=p=>Number.isInteger(p)&&p>=0&&p<4;
const order=a=>Array.isArray(a)&&a.length===4&&a.every(player)&&new Set(a).size===4&&Math.floor(a[0]/2)===Math.floor(a[1]/2);
const within=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;
const contains=(obj,key)=>typeof key==='string'&&Object.hasOwn(obj,key);
const sides=['forehand','backhand'],confidence=['high','medium','low'];
function optional(source,target,key,choices){
 if(source[key]===undefined)return;
 check(choices.includes(source[key]),'Invalid '+key);
 target[key]=source[key];
}

// Keep optional evidence separate from score events. The last two labels belong
// to the editable point, so a saved correction never leaves a duplicate label.
export function validateObservations(raw,r,server){
 const taps=r.touches??[],start=r.start.time,end=r.end.time;
 const result={version:1};
 check(raw?.version===1,'Unsupported contact observations');
 const time=t=>Number.isFinite(t)&&t>=start&&t<=end;
 for(const k of ['confidence','finalConfidence','previousConfidence'])optional(raw,result,k,confidence);
 optional(raw,result,'previousSide',sides);
 if(raw.previousReturnType!==undefined){
  check(r.point.previousShot==='return'&&contains(returnTypes,raw.previousReturnType),'Check previous return type.');
  result.previousReturnType=raw.previousReturnType;
 }
 if(result.previousSide||result.previousConfidence)check(player(r.point.previousPlayer),'Choose the previous player first.');
 for(const k of ['reason','assistReason']){
  if(raw[k]===undefined)continue;
  check(typeof raw[k]==='string'&&raw[k].length<=300,'Use at most 300 characters per note.');
  if(raw[k].trim())result[k]=raw[k].trim();
 }
 if(raw.serve!==undefined){
  const s=raw.serve;
  check(s&&player(s.player)&&s.player===server&&r.point.outcome!=='double_fault','Confirm the server before tagging a serve.');
  const serve={player:server};
  if(s.t!==undefined){
   check(time(s.t)&&s.t<=(taps[0]?.snapshot.time??end)&&(!r.firstFault||s.t>r.firstFault.time),'Check serve time.');
   serve.t=s.t;
  }
  if(s.order!==undefined){check(order(s.order),'Check court order.');serve.order=[...s.order]}
  optional(s,serve,'side',sides);optional(s,serve,'confidence',confidence);
  result.serve=serve;
 }
 if(raw.lets!==undefined){
  check(Array.isArray(raw.lets)&&raw.lets.length<=100&&raw.lets.every((t,i)=>time(t)&&t<(result.serve?.t??taps[0]?.snapshot.time??end)&&t!==r.firstFault?.time&&(!i||t>raw.lets[i-1])),'Check let times.');
  result.lets=[...raw.lets];
 }
 if(raw.taps!==undefined){
  const used=new Set();
  check(Array.isArray(raw.taps)&&raw.taps.length<=taps.length,'Invalid contact list.');
  result.taps=raw.taps.map(x=>{
   const t=taps[x.index];
   check(Number.isInteger(x.index)&&t&&x.player===t.player&&!used.has(x.index),'Contact sequence changed. Review the rally.');
   used.add(x.index);
   const v={index:x.index,player:t.player};
   optional(x,v,'side',sides);optional(x,v,'confidence',confidence);
   if(x.shot!==undefined){
    check(contains(shots,x.shot)&&x.shot!=='serve'&&(x.shot!=='return'||x.index===0),'Check serve and return order.');
    v.shot=x.shot;
   }
   if(x.returnType!==undefined){
    check(x.index===0&&contains(returnTypes,x.returnType)&&(x.shot??r.point.previousShot)==='return','Check return type.');
    v.returnType=x.returnType;
   }
   const attempt=r.attempts?.find(a=>a.touchIndex===x.index);
   if(v.shot==='smash')check(attempt,'A tagged smash needs a linked attempt.');
   if(v.shot&&attempt)check(v.shot==='smash','This contact has a linked smash.');
   return v;
  }).sort((a,b)=>a.index-b.index);
 }
 const opening=r.point.opening;
 if(opening){
  const first=result.taps?.find(t=>t.index===0&&t.shot==='return');
  const previous=r.point.previousShot==='return';
  for(const [field,values] of [
   ['returnSide',[first?.side,previous?result.previousSide:null]],
   ['returnType',[first?.returnType,previous?result.previousReturnType:null]],
  ])check(!opening[field]||values.every(v=>!v||opening[field]===v),'Conflicting return observations.');
 }
 if(raw.changes!==undefined){
  check(Array.isArray(raw.changes)&&raw.changes.length<=500,'Invalid position changes.');
  result.changes=raw.changes.map(c=>{
   check(time(c.t)&&order(c.from)&&order(c.to)&&['crossing','switch','ends'].includes(c.kind)&&
    (c.kind==='ends')===(Math.floor(c.from[0]/2)!==Math.floor(c.to[0]/2))&&
    (c.kind==='crossing'||String(c.from)!==String(c.to)),'Check switch and end changes.');
   return {t:c.t,from:[...c.from],to:[...c.to],kind:c.kind};
  });
 }
 // One row per time. Values are [x metres, y metres, 1s km/h] by roster slot.
 if(raw.movement!==undefined){
  check(Array.isArray(raw.movement)&&raw.movement.length<=5000,'Invalid movement samples.');
  result.movement=raw.movement.map((row,i)=>{
   check(Array.isArray(row)&&row.length===5&&time(row[0])&&(!i||row[0]>raw.movement[i-1][0]),'Check sample times.');
   return [row[0],...row.slice(1).map(v=>{
    if(v===null)return null;
    check(Array.isArray(v)&&v.length===3&&((within(v[0],10)&&within(v[1],20))||(v[0]===null&&v[1]===null&&v[2]!==null))&&
     (v[2]===null||within(v[2],36)&&row[0]+1<end),'Check court coordinates and one-second speed.');
    return [...v];
   })];
  });
 }
 return result;
}

// Explicitly link a middle smash to its tap. Never silently duplicate an
// independently recorded attempt for the same player.
export function recordObservations(r,raw,server){
 if(!raw)return;
 for(const tap of raw.taps??[]){
  if(tap.shot!=='smash')continue;
  const t=r.touches?.[tap.index];
  check(t&&t.player===tap.player,'Review the smash contact.');
  const attempts=r.attempts??=[];
  let a=attempts.find(a=>a.touchIndex===tap.index);
  if(!a&&tap.reuse!==undefined&&tap.reuse!=='new'){
   a=attempts[tap.reuse];
   check(Number.isInteger(tap.reuse)&&a&&a.player===t.player&&a.touchIndex===undefined&&tap.reuse!==r.point.smashAttemptIndex,'Choose an available attempt.');
  }
  if(!a){
   check(tap.reuse==='new'||!attempts.some(x=>x.player===t.player&&x.touchIndex===undefined),'Choose an existing smash or confirm a new attempt.');
   check(attempts.length<100,'Too many smash attempts.');
   a={player:t.player};attempts.push(a);
  }
  a.snapshot=t.snapshot;a.touchIndex=tap.index;
  optional(tap,a,'smashType',['power','soft','x3']);
 }
 r.observations=validateObservations(raw,r,server);
}
