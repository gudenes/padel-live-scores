import {afterAll,beforeAll,beforeEach,describe,expect,it} from 'vitest'
import {PGlite} from '@electric-sql/pglite'
import {trainingAnnotationsQuery} from '../dataset-metadata-query'
import {resolveDatasetMetadata} from '../dataset-metadata'

let db:PGlite
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const roster=Array.from({length:4},(_,i)=>id(i+1))
beforeAll(async()=>{
  db=new PGlite()
  await db.exec(`
    create table players(id uuid primary key,category text,ranking integer);
    create table tournaments(id uuid primary key,name text,level text);
    create table matches(id uuid primary key,category text,tournament_id uuid,pair1_player1_id uuid,pair1_player2_id uuid,pair2_player1_id uuid,pair2_player2_id uuid);
    create table operator_manual_scouting_matches(id uuid primary key,players jsonb);
    create table match_video_uploads(id uuid primary key,file_name text,duration_seconds numeric,match_id uuid,match_kind text);
    create table lab_vision_jobs(id uuid primary key,video_id uuid);
    create table lab_vision_annotations(id uuid primary key,job_id uuid,payload jsonb,created_at timestamptz);
  `)
},30000)
afterAll(async()=>{await db?.close()})
beforeEach(async()=>{
  await db.exec('truncate players,tournaments,matches,operator_manual_scouting_matches,match_video_uploads,lab_vision_jobs,lab_vision_annotations')
  for(let i=0;i<roster.length;i++)await db.query('insert into players values($1,$2,$3)',[roster[i],'women',i+10])
})

async function addAnnotation(matchId:string,kind:'canonical'|'manual',n:number){
  await db.query('insert into match_video_uploads values($1,$2,$3,$4,$5)',[id(n),'match.mp4',60,matchId,kind])
  await db.query('insert into lab_vision_jobs values($1,$2)',[id(n+1),id(n)])
  await db.query('insert into lab_vision_annotations values($1,$2,$3,$4)',[id(n+2),id(n+1),{id:id(n+2),shot:'Volley'},'2026-12-04T20:00:00Z'])
}
type Row={payload:{id:string};match_id:string;source_job_id:string;video_id:string;match_category:string|null;tournament_id:string|null;tournament_name:string|null;tournament_level:string|null;roster:{id:string|null;category:string|null;ranking:number|null}[]|null}

describe('Training annotation metadata SQL against Postgres',()=>{
  it('joins the canonical match, tournament and all four roster slots in their saved order',async()=>{
    await db.query('insert into tournaments values($1,$2,$3)',[id(30),'Official event','p1'])
    await db.query('insert into matches values($1,$2,$3,$4,$5,$6,$7)',[id(20),'women',id(30),roster[2],roster[0],roster[3],roster[1]])
    await addAnnotation(id(20),'canonical',100)
    const {rows}=await db.query<Row>(trainingAnnotationsQuery)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({match_id:id(20),source_job_id:id(101),video_id:id(100),match_category:'women',tournament_id:id(30),tournament_name:'Official event',tournament_level:'p1'})
    expect(rows[0].roster?.map(player=>player.id)).toEqual([roster[2],roster[0],roster[3],roster[1]])
    expect(resolveDatasetMetadata(rows[0])).toMatchObject({gender:'women',genderSource:'match',level:'professional',levelSource:'tournament'})
  })

  it('uses explicit manual player links and direct-ID fallback without joining a colliding canonical match',async()=>{
    await db.query('insert into tournaments values($1,$2,$3)',[id(30),'Unrelated canonical event','p1'])
    await db.query('insert into matches values($1,$2,$3,$4,$5,$6,$7)',[id(20),'men',id(30),null,null,null,null])
    await db.query('insert into operator_manual_scouting_matches values($1,$2)',[id(20),[
      {id:'local-0',existingPlayerId:roster[2],name:'Label does not establish identity'},
      {id:'local-1',existingPlayerId:roster[0]},
      {id:roster[3]},
      {id:'local-3',existingPlayerId:roster[1]},
    ]])
    await addAnnotation(id(20),'manual',100)
    const {rows}=await db.query<Row>(trainingAnnotationsQuery)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({match_category:null,tournament_id:null,tournament_name:null,tournament_level:null})
    expect(rows[0].roster?.map(player=>player.id)).toEqual([roster[2],roster[0],roster[3],roster[1]])
    expect(resolveDatasetMetadata(rows[0])).toMatchObject({gender:'women',genderSource:'players',level:'professional',levelSource:'players'})
  })

  it('preserves empty canonical slots so one linked ranked player does not certify the match',async()=>{
    await db.query('insert into matches values($1,$2,$3,$4,$5,$6,$7)',[id(20),null,null,roster[0],null,null,null])
    await addAnnotation(id(20),'canonical',100)
    const {rows}=await db.query<Row>(trainingAnnotationsQuery)
    expect(rows[0].roster).toHaveLength(4)
    expect(rows[0].roster?.map(player=>player.id)).toEqual([roster[0],null,null,null])
    expect(resolveDatasetMetadata(rows[0])).toMatchObject({gender:'unknown',level:'unknown'})
  })

  it('keeps unresolved manual slots and does not infer metadata from names or unlinked player IDs',async()=>{
    await db.query('insert into operator_manual_scouting_matches values($1,$2)',[id(20),[
      {id:'local-0',existingPlayerId:roster[0]},
      {id:'local-1',existingPlayerId:roster[1]},
      {id:'local-2',name:'A professional player name'},
      {id:'local-3',existingPlayerId:id(999)},
    ]])
    await addAnnotation(id(20),'manual',100)
    const {rows}=await db.query<Row>(trainingAnnotationsQuery)
    expect(rows[0].roster?.map(player=>player.id)).toEqual([roster[0],roster[1],null,null])
    expect(resolveDatasetMetadata(rows[0])).toMatchObject({gender:'unknown',level:'unknown'})
  })

  it('keeps annotations with a missing match or empty manual roster visible with unknown metadata',async()=>{
    await db.query('insert into operator_manual_scouting_matches values($1,$2)',[id(20),[]])
    await addAnnotation(id(20),'manual',100)
    await addAnnotation(id(21),'canonical',200)
    const {rows}=await db.query<Row>(trainingAnnotationsQuery)
    expect(rows).toHaveLength(2)
    for(const row of rows){expect(row.roster).toBeNull();expect(resolveDatasetMetadata(row)).toMatchObject({gender:'unknown',level:'unknown'})}
  })
})
