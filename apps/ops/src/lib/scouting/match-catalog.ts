import type {Pool} from 'pg'
import { scoutVersion, ULTRA_VERSIONS } from './scout-version'

export const MATCH_PAGE_SIZE=24
export const LEAGUE_GROUPS=[
 {label:'Premier Padel',options:[['premier','All Premier Padel'],['major','Major'],['p1','P1'],['p2','P2'],['finals','Finals']]},
 {label:'FIP',options:[['fip','All FIP'],['fip_platinum','Platinum'],['fip_gold','Gold'],['fip_silver','Silver'],['fip_bronze','Bronze'],['fip_finals','Finals'],['fip_championship','Championship'],['fip_promises','Promises'],['fip_beyond','Beyond'],['fip_other','Other FIP']]}
]
export function catalogFilters(params:Record<string,string|string[]|undefined>){
 const text=(key:string)=>typeof params[key]==='string'?(params[key] as string).slice(0,100):''
 const allowed=(key:string,values:readonly string[])=>values.includes(text(key))?text(key):''
 const validDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:''
 const scouting=allowed('scouting',['scouted','unscouted','pending'])
 const kind=allowed('kind',['match','private'])
 const source=allowed('scoutSource',['manual','ultra'])
 const withSource=scouting!=='pending' && scouting!=='unscouted'
 const ultra=withSource && kind!=='private' && source!=='manual'?allowed('ultra',ULTRA_VERSIONS):''
 const scoutSource=!withSource?'':ultra?'ultra':kind==='private' && source==='ultra'?'':source
 const watchlist=allowed('watchlist',['1'])
 const events=typeof params.events==='string'?[...new Set(params.events.slice(0,370).split(',').filter(id=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)))].slice(0,10).join(','):''
 const rawPlayers=typeof params.watched==='string'?params.watched:''
 const watched=watchlist?[...new Set(rawPlayers.split(',').filter(id=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)))].slice(0,50).join(','):''
 return {events,category:allowed('category',['men','women']),tournamentQuery:text('tournamentQuery').trim(),assistant:allowed('assistant',['1']),playerName:text('playerName').trim(),outcome:allowed('outcome',['won','lost']) as ''|'won'|'lost',from:validDate(text('from')),to:validDate(text('to')),round:allowed('round',['final','semifinal','quarterfinal','round_of_16','round_of_32','round_of_64']),tournament:/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text('tournament'))?text('tournament'):'',tournamentLabel:typeof params.tournamentLabel==='string'?params.tournamentLabel.trim().slice(0,300):'',watchlist,watched,mine:allowed('mine',['1']),player:/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text('player'))?text('player'):'',league:allowed('league',LEAGUE_GROUPS.flatMap(g=>g.options.map(([value])=>value))),q:text('q').trim(),status:allowed('status',['finished','live','scheduled','walkover','retired']),
  kind,scouting:scoutSource?'scouted':scouting,scoutSource,ultra,
  scouter:text('scouter').trim(),date:validDate(text('date')),
  page:Math.max(1,Math.min(100000,Number.parseInt(text('page')||'1')||1))}
}
export type CatalogFilters=ReturnType<typeof catalogFilters>
export function catalogUrl(filters:CatalogFilters,changes:Partial<CatalogFilters>={}){
 const p=new URLSearchParams(),merged={...filters,...changes}
 if(!merged.player){merged.playerName='';merged.outcome=''}
 for(const [key,value] of Object.entries(merged))if((value!==''||key==='league'||key==='date')&&(key!=='page'||value!==1))p.set(key,String(value))
 return '/scouting'+(p.size?'?'+p:'?view=all')
}
// Page lightweight metadata first. Never fetch or replay every scouting document.
// Keep the window and displayed page in the same order. Recent results precede upcoming fixtures.
const CATALOG_ORDER=`case when sort_date is null then 3 else 0 end,
 case when ($13::uuid is not null or $14='1') then case when match_status='live' then 0 when match_status='scheduled' then 1 else 2 end
 else case when match_status='scheduled' then 1 else 0 end end,
 case when match_status='scheduled' then sort_date end asc nulls last,
 sort_date desc nulls last,match_id desc,kind`
export const CATALOG_SQL=`with sessions as (
 select match_id,updated_at,updated_by,assigned_scouter_user_id,creator_user_id,score->>'phase' as scout_phase,'match'::text as kind,'video'::text as source from public.operator_video_scouting_sessions
 union all
 select match_id,updated_at,updated_by,assigned_scouter_user_id,creator_user_id,score->>'phase','private','video' from public.operator_manual_video_scouting_sessions
 union all
 select match_id,updated_at,updated_by,null,null,null,'match','admin' from public.operator_scouting_sessions a
 where not exists(select 1 from public.operator_video_scouting_sessions v where v.match_id=a.match_id)
 ), catalog as (
 select m.id as match_id,'match'::text as kind,m.scheduled_at as sort_date,m.scheduled_at as match_date,
 m.tournament_id,t.level as league_tier,m.status::text as match_status,m.duration,m.round,m.category,m.winner_pair,coalesce(t.name,'Tournament') as tournament_name,t.location as tournament_location,t.country as tournament_country,
 null::jsonb as players,
 array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id] as player_ids,
 array[m.pair1_player1_name,m.pair1_player2_name,m.pair2_player1_name,m.pair2_player2_name] as player_names
 from public.matches m left join public.tournaments t on t.id=m.tournament_id
 union all
 select pm.id,'private',coalesce(pm.match_date::timestamptz,pm.created_at),pm.match_date::timestamptz,
 null::uuid,null,null,null,null,null,null::integer,coalesce(nullif(pm.tournament_label,''),'Private match'),null::text,null::text,pm.players,null::uuid[],null::text[]
 from public.operator_manual_scouting_matches pm
 ), filtered as (
 select c.*,s.source,s.updated_at,s.updated_by,s.assigned_scouter_user_id,u.email as assigned_email,
 (s.match_id is not null) as has_scouting
 from catalog c left join sessions s on s.match_id=c.match_id and s.kind=c.kind
 left join public.users u on u.id=s.assigned_scouter_user_id
 where ($1='' or c.players::text ilike '%'||$1||'%' or array_to_string(c.player_names,' ') ilike '%'||$1||'%' or c.tournament_name ilike '%'||$1||'%' or c.tournament_location ilike '%'||$1||'%' or exists(select 1 from public.players sp where sp.id=any(c.player_ids) and (sp.name ilike '%'||$1||'%' or sp.display_name ilike '%'||$1||'%')))
 and ($23='' or c.category::text=$23)
 and ($25::uuid[] is null or (s.match_id is not null and
   (c.kind='match' and s.source='video' and c.match_id=any($25::uuid[])) <> $26::boolean))
 and ($24::uuid[] is null or c.tournament_id=any($24::uuid[]))
 and ($16::uuid is null or c.tournament_id=$16::uuid)
 and ($17='' or (c.kind='private' and c.tournament_name=$17))
 and ($2='' or c.match_status=$2) and ($3='' or c.kind=$3)
 and ($4='' or ($4='scouted' and s.match_id is not null) or ($4='unscouted' and s.match_id is null) or ($4='pending' and s.source='video' and coalesce(s.scout_phase,'')<>'finished'))
 and ($5='' or coalesce(u.email,s.updated_by,'') ilike '%'||$5||'%')
 and ($10='' or ($10='1' and ($11::uuid is not null and (s.assigned_scouter_user_id=$11::uuid or s.creator_user_id=$11::uuid) or (s.source='admin' and s.updated_by=$12 and $12<>''))))
 and ($13::uuid is null or $13::uuid=any(c.player_ids))
 and ($14='' or c.player_ids && $15::uuid[])
 and ($9='' or ($9='premier' and c.league_tier in ('major','p1','p2','finals')) or ($9='fip' and left(c.league_tier,4)='fip_') or c.league_tier=$9)
 and ($6='' or (c.match_date >= (nullif($6,'')::date::timestamp at time zone 'Europe/Madrid')
   and c.match_date < ((nullif($6,'')::date+1)::timestamp at time zone 'Europe/Madrid')))
 and ($18='' or (c.kind='match' and c.match_status='finished' and $13::uuid is not null and (($13::uuid=any(c.player_ids[1:2]) and c.winner_pair=case when $18='won' then 1 else 2 end) or ($13::uuid=any(c.player_ids[3:4]) and c.winner_pair=case when $18='won' then 2 else 1 end))))
 and ($19='' or c.match_date >= (nullif($19,'')::date::timestamp at time zone 'Europe/Madrid'))
 and ($20='' or c.match_date < ((nullif($20,'')::date+1)::timestamp at time zone 'Europe/Madrid'))
 and ($21='' or regexp_replace(lower(c.round),'[ _-]','','g')=any(case $21 when 'final' then array['final','finals','f'] when 'semifinal' then array['semifinal','semifinals','sf','1/2'] when 'quarterfinal' then array['quarterfinal','quarterfinals','quarter','qf','1/4'] when 'round_of_16' then array['roundof16','r16','1/8'] when 'round_of_32' then array['roundof32','r32','1/16'] when 'round_of_64' then array['roundof64','r64','1/32'] else array[]::text[] end))
 and ($22='' or strpos(lower(c.tournament_name),lower($22))>0)
 ), paged as materialized (
 select *, count(*) over()::int as match_count from filtered order by ${CATALOG_ORDER} limit $7 offset $8
 ) select f.*,coalesce(f.players,(select jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(p.name,f.player_names[slot.n],'Player TBC'),'display_name',nullif(p.display_name,''),'avatar_url',p.avatar_url,'country',p.country,'ranking',p.ranking) order by slot.n) from generate_subscripts(f.player_ids,1) as slot(n) left join public.players p on p.id=f.player_ids[slot.n])) as players,
 (select jsonb_agg(jsonb_build_object('a',st.pair1_games,'b',st.pair2_games) order by st.set_number) from public.sets st where st.match_id=f.match_id and f.kind='match') as official_sets,
 (select jsonb_agg(jsonb_build_object('set',s.set_number,'winner',g.winner_pair,'tiebreak',g.is_tiebreak,
    'server',case when g.server_player_id=any(f.player_ids[1:2]) then 1 when g.server_player_id=any(f.player_ids[3:4]) then 2 end))
  from public.games g join public.sets s on s.id=g.set_id
  where f.kind='match' and g.match_id=f.match_id and g.winner_pair in (1,2)) as game_results,
 (f.kind='match' and (exists(select 1 from public.match_points mp where mp.match_id=f.match_id) or exists(select 1 from public.games g where g.match_id=f.match_id and cardinality(g.points)>0))) as has_pbp
 from paged f order by ${CATALOG_ORDER}`

// Project just the identity fields checked by Match Detail. The common path
// reads them only for the visible page, alongside the saved scores.
const VERSION_IDENTITY = `jsonb_build_object(
 'label',document->'label','captureMode',document->'captureMode',
 'setup',jsonb_build_object('processedVideoId',document#>'{setup,processedVideoId}'),
 'rallies',jsonb_build_array(jsonb_build_object('start',jsonb_build_object(
    'documentId',document#>'{rallies,0,start,documentId}','videoId',document#>'{rallies,0,start,videoId}'))))`

async function ultraMatchIds(db: Pick<Pool, 'query'>, version: string) {
 // Origin survives edits and new releases, even when Match Detail can no
 // longer certify a specific version. Never classify by a missing badge.
 if (!version) {
  const imports = await db.query(
   `select match_id from public.operator_video_scouting_sessions
    where document->>'label' ilike 'LabVision Ultra %'`,
  )
  return imports.rows.map(row => row.match_id)
 }
 // An exact version requires the same evidence as the report badge.
 const candidates = await db.query(
  `select match_id,revision,'video' as source,${VERSION_IDENTITY} as original
   from public.operator_video_scouting_sessions
   where score->>'phase'='finished' and document->>'label' like $1`,
  ['LabVision Ultra ' + version + ' / %'],
 )
 return candidates.rows.filter(row => scoutVersion(row) === version).map(row => row.match_id)
}

export async function loadMatchCatalog(db:Pick<Pool,'query'>,filters:CatalogFilters,viewer:{id?:string;email?:string|null}={},paginateAll=false, editions?:(page?:string[])=>Promise<string[]>){
 const {q,status,kind,scouting,scouter,date,page,league,mine,player,watchlist,watched}=filters
 const limited=!paginateAll&&filters.assistant!=='1'&&(!!player||watchlist==='1')
 const size=limited?10:MATCH_PAGE_SIZE
 // Manual includes private and admin sessions. Exclude Ultra imports before
 // counting and paging, keeping the existing With scouting scope.
 const ultraIds=filters.scoutSource?await ultraMatchIds(db,filters.ultra):null
 const selected=ultraIds && editions && (!filters.ultra||filters.ultra==='1.4') ? await editions() : []
 if(ultraIds) ultraIds.push(...selected)
 const result=await db.query(CATALOG_SQL,[q,status,kind,scouting,scouter,date,size+1,limited?0:(page-1)*size,league,mine,viewer.id??null,viewer.email??'',player||null,watchlist,watched?watched.split(','):[],filters.tournament||null,filters.tournamentLabel,filters.outcome,filters.from,filters.to,filters.round,filters.tournamentQuery,filters.category,filters.events?filters.events.split(','):null,ultraIds,filters.scoutSource==='manual'])
 const rows=result.rows.slice(0,size),hasNext=!limited&&result.rows.length>size
 const ids=rows.filter(r=>r.has_scouting).map(r=>r.match_id)
 if(ids.length){
  const active=editions && !ultraIds ? await editions(ids) : selected
  const saved=await db.query(`select match_id,'match' as kind,'video' as source,players,
   case when jsonb_typeof(score->'sets')='array' and score->>'phase' is not null then null else document end as document,
   revision,score->>'phase' as phase,score->'sets' as saved_sets,
   case when score->>'phase'='finished' then ${VERSION_IDENTITY} end as original
   from public.operator_video_scouting_sessions where match_id=any($1::uuid[])
   union all select match_id,'private','video',players,
   case when jsonb_typeof(score->'sets')='array' and score->>'phase' is not null then null else document end,
   revision,score->>'phase',score->'sets',null from public.operator_manual_video_scouting_sessions where match_id=any($1::uuid[])
   union all select match_id,'match','admin',players,document,revision,null,null,null from public.operator_scouting_sessions a where match_id=any($1::uuid[]) and not exists(select 1 from public.operator_video_scouting_sessions v where v.match_id=a.match_id)`,[ids])
  const byId=new Map(saved.rows.map(r=>[r.kind+':'+r.match_id,r]))
  for(const row of rows){const session=byId.get(row.kind+':'+row.match_id);if(session){
   // Saved roster order must match the scouting timeline; catalog avatars stay attached by ID.
   type Profile = {id:string;avatar_url?:string;country?:string;ranking?:number;existingPlayerId?:string;display_name?:string}
   const roster=(row.players as Profile[]).filter(p=>p.id)
   row.avatars=Object.fromEntries(roster.map(p=>[p.id,p.avatar_url]))
   const profiles=new Map(roster.map(p=>[p.id,p]))
   const players=session.players.map((p:Profile)=>{const profile=profiles.get(p.id);return {...p,...(profile?{existingPlayerId:profile.existingPlayerId,display_name:profile.display_name,avatar_url:profile.avatar_url||p.avatar_url,country:profile.country||p.country,ranking:profile.ranking}:{})}})
   const {original, ...savedSession}=session
   const ultraVersion=session.kind==='match' && session.phase==='finished'
    ? active.includes(row.match_id) ? '1.4' : scoutVersion({source:session.source,revision:session.revision,original}) : undefined
   Object.assign(row,savedSession,{players,ultraVersion})
   // The video save transaction stores the score from the same revision.
   // Legacy documents without it still use the validated replay.
   if(session.source==='video' && !session.document && Array.isArray(session.saved_sets)){
    row.cardSummary={completed:session.phase==='finished',failed:false,sets:session.saved_sets}
   }
  }}
 }
 return {rows,hasNext,total:Number(result.rows[0]?.match_count??0)}
}
