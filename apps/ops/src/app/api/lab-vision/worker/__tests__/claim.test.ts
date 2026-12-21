import {PGlite} from '@electric-sql/pglite';
import {beforeAll,afterAll,beforeEach,it,expect,vi} from 'vitest';
const {query,connect}=vi.hoisted(()=>({query:vi.fn(),connect:vi.fn()}));
vi.mock('@/lib/db',()=>({pgPool:()=>({query,connect})}));
vi.mock('@/lib/operators',()=>({isUserOperator:async()=>true}));
vi.mock('@/lib/match-video-storage',()=>({videoStorage:vi.fn(),playbackVideo:async()=>({url:'test'})}));
vi.mock('@/lib/lab-vision/prepare-review',()=>({prepareReview:vi.fn(),anchorAlignment:vi.fn(),savedScout:vi.fn()}));
import {POST} from '../route';
let db:PGlite;
beforeAll(async()=>{db=new PGlite();await db.exec(`create table lab_vision_jobs(id text primary key,video_id text,owner_user_id text,worker_id text,attempt_id text,status text,stage text,lease_until timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),setup jsonb)`)});
afterAll(async()=>{await db.close()});
beforeEach(async()=>{
 await db.exec('delete from lab_vision_jobs');
 query.mockImplementation(async(sql:string)=>({rows:sql.startsWith('select * from public.lab_vision_workers')?[{id:'worker',owner_user_id:'owner'}]:sql.includes('match_video_uploads')?[{id:'video'}]:[]}));
 connect.mockResolvedValue({query:async(sql:string,args?:unknown[])=>sql.includes('pg_advisory_xact_lock')?{rows:[]}:db.query(sql,args),release:vi.fn()});
});
const claim=(capabilities?:string[])=>POST(new Request('http://localhost/api/lab-vision/worker',{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(64)},body:JSON.stringify({action:'claim',capabilities})}));
async function insert(setup:object,status='queued') {await db.query("insert into lab_vision_jobs(id,video_id,owner_user_id,worker_id,status,lease_until,setup) values('job','video','owner','worker',$1,now()+interval '2 minutes',$2)",[status,JSON.stringify(setup)])}
it('older workers leave player-only jobs queued',async()=>{await insert({includeBallTracking:false});expect(await (await claim()).json()).toEqual({job:null});expect((await db.query<{status:string}>('select status from lab_vision_jobs')).rows[0].status).toBe('queued')});
it('capable workers can claim player-only jobs',async()=>{await insert({includeBallTracking:false});const r=await (await claim(['optional-ball-tracking-v1'])).json();expect(r.job.setup.includeBallTracking).toBe(false);expect((await db.query<{status:string}>('select status from lab_vision_jobs')).rows[0].status).toBe('running')});
it.each([{}, {includeBallTracking:true}])('older workers still claim legacy and opted-in jobs: %j',async setup=>{await insert(setup);expect((await (await claim()).json()).job.id).toBe('job')});
it('does not resume a player-only lease on an older worker',async()=>{await insert({includeBallTracking:false},'running');expect(await (await claim()).json()).toEqual({job:null});expect((await (await claim(['optional-ball-tracking-v1'])).json()).job.id).toBe('job')});
it('rejects directly registered imports with a different roster before publishing',async()=>{
 const id='53969a2c-431f-4ccc-a0e0-fc4cc84bcdfa'
 const {videoStorage}=await import('@/lib/match-video-storage')
 vi.mocked(videoStorage).mockReturnValueOnce({client:{},Bucket:'test'} as never)
 query.mockReset()
  .mockResolvedValueOnce({rows:[{id:'worker',owner_user_id:'owner'}]})
  .mockResolvedValueOnce({rows:[]})
  .mockResolvedValueOnce({rows:[{id,video_id:'video',setup:{playerIds:['a','b','c','d']}}]})
  .mockResolvedValueOnce({rows:[{roster_ids:['a','b','c','other']}]})
 const response=await POST(new Request('http://localhost/api/lab-vision/worker',{
  method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(64)},
  body:JSON.stringify({id,attemptId:id,action:'complete',viewer:{version:1}})
 }))
 expect(response.status).toBe(409)
 expect((await response.json()).error).toMatch(/player IDs/)
 expect(query).toHaveBeenCalledTimes(4)
})
