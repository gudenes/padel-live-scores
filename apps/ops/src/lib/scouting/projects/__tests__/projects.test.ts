import {beforeAll,afterAll,describe,it,expect} from 'vitest'
import {PGlite} from '@electric-sql/pglite'
import {parseDefinition,parseMutation,projectPredicate,type ProjectDefinition,type ScoutingProject} from '../rules'
import {defaultListFilters,parseListFilters,matchesListFilters} from '../list-filters'
import {applyMutation} from '../store'
import {loadProjectResults,membershipQuery} from '../data'
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const pair:ProjectDefinition={match:'all',rules:[{field:'pair',players:[{id:id(1),name:'Tapia'},{id:id(2),name:'Coello'}]}]}
const project:ScoutingProject={...pair,id:id(10),name:'Tapia & Coello',revision:0}
describe('project validation and concurrent edits',()=>{
 it('rejects incomplete pairs, duplicate players, invalid dates and arbitrary SQL fields',()=>{
  for(const rules of [[{field:'pair',players:[]}],[{field:'pair',players:[null,{id:id(2),name:'Coello'}]}],[{field:'pair',players:[{id:id(1),name:'A'},{id:id(1),name:'A'}]}],[{field:'from',value:'2026-02-30'}],[{field:'from',value:'2026-12-01'},{field:'to',value:'2026-11-28'}],[{field:'sql',value:'1=1'}]])expect(()=>parseDefinition({match:'all',rules})).toThrow()
  expect(()=>parseDefinition({match:'all',rules:[]})).toThrow()
 })
 it('parameterizes values and does not use display names to match identity',()=>{
  const q=projectPredicate({...pair,rules:[{field:'player',players:[{id:id(1),name:"'); drop table matches;--"}]}]})
  expect(q.values).toEqual([id(1)]);expect(q.sql).not.toContain('drop table')
  expect(parseMutation({action:'save',project:{...project,name:'  Pair  '}})).toMatchObject({project:{name:'Pair'}})
 })
 it('preserves revisions, rejects duplicate names and stale edits, and retains deletion tombstones',()=>{
  let rows=applyMutation([],{action:'save',project});expect(rows[0].revision).toBe(1)
  expect(()=>applyMutation(rows,{action:'save',project})).toThrow('changed')
  expect(()=>applyMutation(rows,{action:'save',project:{...project,id:id(11),name:'tapia & coello'}})).toThrow('name')
  rows=applyMutation(rows,{action:'delete',id:project.id,revision:1})
  expect(rows[0]).toMatchObject({deleted:true,revision:2})
  expect(()=>applyMutation(rows,{action:'save',project})).toThrow('changed')
 })
})
describe('real SQL rule membership and progress',()=>{
 const db=new PGlite()
 const queryDb=db as unknown as Parameters<typeof loadProjectResults>[0]
 beforeAll(async()=>{
  await db.exec(`create table tournaments(id uuid primary key,name text,level text);
   create table players(id uuid primary key,name text,avatar_url text,country text,ranking int);
   create table sets(match_id uuid,set_number int,pair1_games int,pair2_games int);
   create table matches(id uuid primary key,tournament_id uuid,scheduled_at timestamptz,status text,round text,duration text,category text,pair1_player1_id uuid,pair1_player2_id uuid,pair2_player1_id uuid,pair2_player2_id uuid,pair1_player1_name text,pair1_player2_name text,pair2_player1_name text,pair2_player2_name text);
   create table operator_video_scouting_sessions(match_id uuid primary key,score jsonb);
   create table operator_scouting_sessions(match_id uuid primary key,document jsonb,players jsonb,revision int,updated_at timestamptz);`)
  await db.query('insert into tournaments values($1,$2,$3)',[id(20),'Example major','major'])
  for(let n=1;n<=4;n++)await db.query('insert into players(id,name) values($1,$2)',[id(n),'Player '+n])
  async function match(n:number,players:number[],date='2026-11-28T12:00:00Z',round='Final'){
   await db.query(`insert into matches(id,tournament_id,scheduled_at,status,round,pair1_player1_id,pair1_player2_id,pair2_player1_id,pair2_player2_id) values($1,$2,$3,'finished',$4,$5,$6,$7,$8)`,[id(n),id(20),date,round,...players.map(id)])
  }
  await match(101,[1,2,3,4]);await match(102,[3,4,2,1]);await match(103,[1,3,2,4]);await match(104,[1,2,3,4],'2026-11-27T23:00:00Z','SF');await match(105,[1,2,3,4],'2026-11-28T23:00:00Z','QF')
  await db.query(`insert into operator_video_scouting_sessions values($1,'{"phase":"finished"}'),($2,'{"phase":"playing"}')`,[id(101),id(102)])
 },30000)
 afterAll(()=>db.close())
 it('includes either side and swapped teammate order but excludes opponents',async()=>{
  const q=membershipQuery(pair),r=await db.query<{id:string}>(q.text,q.values)
  expect(r.rows.map(r=>r.id).sort()).toEqual([101,102,104,105].map(id))
 })
 it('combines AND/OR rules and uses Madrid inclusive calendar dates',async()=>{
  const q=membershipQuery({...pair,rules:[...pair.rules,{field:'from',value:'2026-11-28'},{field:'to',value:'2026-11-28'},{field:'round',value:'semifinal'}]})
  expect((await db.query<{id:string}>(q.text,q.values)).rows.map(r=>r.id)).toEqual([id(104)])
  const any=membershipQuery({match:'any',rules:[{field:'round',value:'quarterfinal'},{field:'round',value:'semifinal'}]})
  expect((await db.query(any.text,any.values)).rows).toHaveLength(2)
 })
 it('counts all matches independently of status filtering and official finished status',async()=>{
  const data=await loadProjectResults(queryDb,pair,1,'completed')
  expect(data.counts).toEqual({total:4,completed:1,in_progress:1,not_started:2,needs_review:0})
  expect(data.matches.map(r=>r.id)).toEqual([id(101)]);expect(data.filteredTotal).toBe(1)
 })
 it('automatically reflects newly ingested matches, session updates and changed rules',async()=>{
  await db.query(`insert into matches(id,tournament_id,scheduled_at,status,round,pair1_player1_id,pair1_player2_id,pair2_player1_id,pair2_player2_id) values($1,$2,'2026-12-01','scheduled','Final',$3,$4,$5,$6)`,[id(106),id(20),id(1),id(2),id(3),id(4)])
  await db.query(`update operator_video_scouting_sessions set score='{"phase":"finished"}' where match_id=$1`,[id(102)])
  expect((await loadProjectResults(queryDb,pair)).counts).toMatchObject({total:5,completed:2,not_started:3})
  expect((await loadProjectResults(queryDb,{...pair,rules:[...pair.rules,{field:'to',value:'2026-11-28'}]})).counts.total).toBe(3)
 })
 it('filters rounds and duration before pagination, sorts unknown duration last, and retains whole-project totals',async()=>{
  await db.query("update matches set duration=case id when $1 then '1:30' when $2 then '0:59' when $3 then '2:10' else null end",[id(101),id(102),id(104)])
  await db.query('insert into sets values($1,1,6,4),($1,2,7,5)',[id(101)])
  const data=await loadProjectResults(queryDb,pair,1,'',{...defaultListFilters,round:'final',duration:'long'})
  expect(data.matches.map(m=>m.id)).toEqual([id(101)])
  expect(data.counts.total).toBe(5)
  expect(data.matches[0].card.official_sets).toEqual([{a:6,b:4},{a:7,b:5}])
  expect(data.matches[0].card.duration).toBe('1:30')
  const sorted=await loadProjectResults(queryDb,pair,1,'',{...defaultListFilters,sort:'longest'})
  expect(sorted.matches.slice(0,3).map(m=>m.id)).toEqual([id(104),id(101),id(102)])
  const unknown=await loadProjectResults(queryDb,pair,1,'',{...defaultListFilters,duration:'unknown'})
  expect(unknown.filteredTotal).toBe(2)
 })
 it('excludes byes, walkovers and cancellations from every view and progress, retaining retirements and upcoming matches',async()=>{
  for(const [index,status] of ['bye','walkover','cancelled','canceled','retired'].entries()){
   await db.query(`insert into matches(id,tournament_id,scheduled_at,status,round,pair1_player1_id,pair1_player2_id) values($1,$2,'2026-12-02',$3,'Final',$4,$5)`,[id(500+index),id(20),status,id(1),id(2)])
  }
  // Even a stale session on a non-played draw entry must not reintroduce it.
  await db.query(`insert into operator_video_scouting_sessions values($1,'{"phase":"finished"}')`,[id(500)])
  const result=await loadProjectResults(queryDb,pair)
  expect(result.counts).toMatchObject({total:6,completed:2})
  expect(result.matches.map(m=>m.id)).toContain(id(504))
  const waived=await loadProjectResults(queryDb,{...pair,excludeRetiredMatchId:id(504)})
  expect(waived.counts).toMatchObject({total:5,completed:2,excludedRetirements:1})
  expect(waived.matches.map(m=>m.id)).not.toContain(id(504))
  const scheduled=await loadProjectResults(queryDb,{...pair,excludeRetiredMatchId:id(106)})
  expect(scheduled.counts.total).toBe(6)
  expect(result.matches.map(m=>m.id)).toContain(id(106))
  for(const n of [500,501,502,503])expect(result.matches.map(m=>m.id)).not.toContain(id(n))
  const completed=await loadProjectResults(queryDb,pair,1,'completed')
  expect(completed.filteredTotal).toBe(2)
  await db.query('delete from operator_video_scouting_sessions where match_id=$1',[id(500)])
  await db.query('delete from matches where id=any($1::uuid[])',[[500,501,502,503,504].map(id)])
 })
 it('paginates beyond the first 250 and clamps out-of-range pages',async()=>{
  for(let i=200;i<456;i++)await db.query(`insert into matches(id,tournament_id,scheduled_at,status,round,pair1_player1_id,pair1_player2_id) values($1,$2,'2026-12-02','scheduled','Final',$3,$4)`,[id(i),id(20),id(1),id(2)])
  const first=await loadProjectResults(queryDb,pair),last=await loadProjectResults(queryDb,pair,999)
  expect(first.matches).toHaveLength(250);expect(first.counts.total).toBe(261);expect(last.page).toBe(2);expect(last.matches).toHaveLength(11)
  expect(new Set([...first.matches,...last.matches].map(m=>m.id)).size).toBe(261)
 })
})

it('validates list filters and keeps unknown duration out of numeric ranges',()=>{
 expect(()=>parseListFilters({pageSize:10000})).toThrow()
 expect(()=>parseListFilters({round:'injected'})).toThrow()
 expect(matchesListFilters({round:'SF',duration:'1:00'},{...defaultListFilters,round:'semifinal',duration:'medium'})).toBe(true)
 expect(matchesListFilters({round:'Final',duration:null},{...defaultListFilters,duration:'short'})).toBe(false)
 expect(matchesListFilters({round:'Final',duration:'0:00'},{...defaultListFilters,duration:'unknown'})).toBe(true)
})
