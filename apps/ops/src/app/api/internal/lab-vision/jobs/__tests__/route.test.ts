import {beforeEach,describe,it,expect,vi} from 'vitest';
vi.mock('@/lib/auth',()=>({auth:vi.fn(async()=>({user:{id:'owner',isOperator:true}}))}));
const {query}=vi.hoisted(()=>({query:vi.fn()}));vi.mock('@/lib/db',()=>({pgPool:()=>({query})}));
vi.mock('@/lib/rate-limit',()=>({check:()=>({allowed:true})}));
vi.mock('@/lib/match-video-storage',()=>({videoStorage:vi.fn()}));
vi.mock('@/lib/lab-vision/prepare-review',()=>({savedScout:vi.fn(),anchorAlignment:vi.fn()}));
import {POST} from '../route';
const id='53969a2c-431f-4ccc-a0e0-fc4cc84bcdfa';
const roster=['p1','p2','p3','p4'];
const setup={playerIds:roster,version:1,confirmed:true,file:{name:'match.mp4',size:100},duration:100,matchStart:5,calibrationTime:8,offset:0,recording:'broadcast',points:[{x:.2,y:.2},{x:.8,y:.2},{x:.9,y:.9},{x:.1,y:.9},{x:.15,y:.5},{x:.85,y:.5},...Array(4).fill({x:.4,y:.4})],identities:['a','b','c','d'],playerNames:['a','b','c','d']};
const req=(extra:object={})=>new Request('http://localhost:3016/api/internal/lab-vision/jobs',{method:'POST',headers:{Origin:'http://localhost:3016','Content-Type':'application/json'},body:JSON.stringify({action:'run',videoId:id,scope:'full',setup,...extra})});
beforeEach(()=>{query.mockReset();query.mockResolvedValueOnce({rows:[{id,file_name:'match.mp4',roster_ids:roster,byte_size:100,duration_seconds:100}]}).mockResolvedValueOnce({rows:[{id:'new-job'}]})});
describe('optional ball tracking',()=>{
 it.each([{}, {includeBallTracking:false}, {setup:{...setup,includeBallTracking:true}}])('defaults new jobs to player-only: %j',async extra=>{expect((await POST(req(extra))).status).toBe(200);expect(JSON.parse(query.mock.calls[1][1][3])).toMatchObject({includeBallTracking:false,analysisSeconds:95})});
 it('persists an explicit opt-in for a sample',async()=>{expect((await POST(req({scope:'sample',includeBallTracking:true}))).status).toBe(200);expect(JSON.parse(query.mock.calls[1][1][3])).toMatchObject({includeBallTracking:true,analysisSeconds:60})});
 it.each(['false',1,null])('rejects non-boolean option %j',async includeBallTracking=>{expect((await POST(req({includeBallTracking}))).status).toBe(400);expect(query).toHaveBeenCalledTimes(1)});
});
it('rejects a stale roster before creating a job',async()=>{
 const response=await POST(req({setup:{...setup,playerIds:['p1','p2','p3','wrong']}}))
 expect(response.status).toBe(400)
 expect(query).toHaveBeenCalledTimes(1)
})
