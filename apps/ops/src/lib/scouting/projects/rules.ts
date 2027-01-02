import {LEAGUE_GROUPS} from '../match-catalog'
export const ruleFields={player:'Player',pair:'Pair playing together',tier:'Tournament tier',round:'Round',from:'Date on or after',to:'Date on or before'} as const
export const rounds={final:'Final',semifinal:'Semifinal',quarterfinal:'Quarterfinal',round_of_16:'Round of 16',round_of_32:'Round of 32',round_of_64:'Round of 64'} as const
export type ProjectPlayer={id:string;name:string}
export type ProjectRule={field:'player'|'pair';players:ProjectPlayer[]}|{field:'tier'|'round'|'from'|'to';value:string}
export type ProjectDefinition={match:'all'|'any';rules:ProjectRule[];excludeRetiredMatchId?:string}
export type ScoutingProject=ProjectDefinition & {id:string;name:string;revision:number}
export type ListedProject=ScoutingProject & {shared?:boolean;shares?:({id:string;email:string}|{id:string;role:'scouter'})[]}
export class ProjectError extends Error {constructor(message:string,public status=400){super(message)}}
export const isUuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new ProjectError('Invalid project.');return v as Record<string,unknown>}
export function parseDefinition(input:unknown):ProjectDefinition {
 const v=object(input)
 if(v.match!=='all'&&v.match!=='any')throw new ProjectError('Choose whether all or any rules must match.')
 if(!Array.isArray(v.rules)||!v.rules.length||v.rules.length>12)throw new ProjectError('Add between 1 and 12 rules.')
 const rules=v.rules.map((input):ProjectRule=>{
  const r=object(input)
  if(r.field==='player'||r.field==='pair'){
   const count=r.field==='pair'?2:1
   if(!Array.isArray(r.players)||r.players.length!==count)throw new ProjectError(`Select ${count===2?'two players for the pair':'a player'} from search results.`)
   const players=Array.from(r.players,value=>{const p=object(value);if(!isUuid(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>200)throw new ProjectError('Select a valid player.');return {id:p.id.toLowerCase(),name:p.name.trim()}})
   if(new Set(players.map(p=>p.id)).size!==count)throw new ProjectError('Choose two different players for a pair.')
   return {field:r.field,players}
  }
  if(typeof r.value!=='string'||!r.value)throw new ProjectError('Complete every rule before saving.')
  if(r.field==='tier'&&LEAGUE_GROUPS.some(g=>g.options.some(([v])=>v===r.value)))return {field:r.field,value:r.value}
  if(r.field==='round'&&Object.hasOwn(rounds,r.value))return {field:r.field,value:r.value}
  if((r.field==='from'||r.field==='to')&&/^\d{4}-\d{2}-\d{2}$/.test(r.value)&&Number.isFinite(Date.parse(r.value))&&new Date(r.value).toISOString().slice(0,10)===r.value)return {field:r.field,value:r.value}
  throw new ProjectError('Choose a valid rule and value.')
 })
 if(v.match==='all'){
  const from=rules.filter(r=>r.field==='from').map(r=>'value' in r?r.value:'').sort().at(-1)
  const to=rules.filter(r=>r.field==='to').map(r=>'value' in r?r.value:'').sort()[0]
  if(from&&to&&from>to)throw new ProjectError('The end date must be on or after the start date.')
 }
 return {match:v.match,rules}
}
export function parseProject(input:unknown):ScoutingProject {
 const v=object(input)
 if(!isUuid(v.id)||typeof v.name!=='string'||!v.name.trim()||v.name.trim().length>80||!Number.isSafeInteger(v.revision)||Number(v.revision)<0)throw new ProjectError('Give the project a name of up to 80 characters and a valid revision.')
 return {...parseDefinition(v),id:v.id.toLowerCase(),name:v.name.trim(),revision:Number(v.revision)}
}
export type ProjectMutation={action:'save';project:ScoutingProject}|{action:'delete';id:string;revision:number}
export function parseMutation(input:unknown):ProjectMutation {
 const v=object(input)
 if(v.action==='save')return {action:'save',project:parseProject(v.project)}
 if(v.action==='delete'&&isUuid(v.id)&&Number.isSafeInteger(v.revision)&&Number(v.revision)>0)return {action:'delete',id:v.id.toLowerCase(),revision:Number(v.revision)}
 throw new ProjectError('Invalid project request.')
}
export function describeRule(r:ProjectRule){
 if('players' in r)return r.players.map(p=>p.name).join(' + ')+(r.field==='pair'?' playing together':' in match')
 if(r.field==='tier')return LEAGUE_GROUPS.flatMap(g=>g.options).find(([v])=>v===r.value)?.[1]??r.value
 if(r.field==='round')return rounds[r.value as keyof typeof rounds]
 return `${r.field==='from'?'From':'Through'} ${r.value}`
}
export function projectPredicate(input:ProjectDefinition){
 const definition=parseDefinition(input),values:unknown[]=[]
 const bind=(v:unknown)=>{values.push(v);return '$'+values.length}
 const ids='array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]'
 const aliases:Record<string,string[]>={final:['final','finals','f'],semifinal:['semifinal','semifinals','sf','1/2'],quarterfinal:['quarterfinal','quarterfinals','quarter','qf','1/4'],round_of_16:['roundof16','r16','1/8'],round_of_32:['roundof32','r32','1/16'],round_of_64:['roundof64','r64','1/32']}
 const clauses=definition.rules.map(r=>{
  if(r.field==='player')return `${bind(r.players[0].id)}::uuid=any(${ids})`
  if(r.field==='pair'){const p=bind(r.players.map(p=>p.id));return `(${p}::uuid[] <@ array[m.pair1_player1_id,m.pair1_player2_id] or ${p}::uuid[] <@ array[m.pair2_player1_id,m.pair2_player2_id])`}
  if(!('value' in r))throw new ProjectError('Invalid rule.')
  if(r.field==='tier'){if(r.value==='premier')return `t.level=any(${bind(['major','p1','p2','finals'])}::text[])`;if(r.value==='fip')return `left(t.level,4)=${bind('fip_')}`;return `t.level=${bind(r.value)}`}
  if(r.field==='round')return `regexp_replace(lower(m.round),'[ _-]','','g')=any(${bind(aliases[r.value])}::text[])`
  if(r.field==='from')return `m.scheduled_at>=(${bind(r.value)}::date::timestamp at time zone 'Europe/Madrid')`
  return `m.scheduled_at<((${bind(r.value)}::date+1)::timestamp at time zone 'Europe/Madrid')`
 })
 return {sql:'('+clauses.map(c=>'('+c+')').join(definition.match==='all'?' and ':' or ')+')',values}
}
