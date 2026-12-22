import {beforeEach,describe,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({auth:vi.fn(),list:vi.fn(),mutate:vi.fn(),load:vi.fn()}))
vi.mock('@/lib/auth',()=>({auth:mocks.auth}))
vi.mock('@/lib/db',()=>({pgPool:()=>({})}))
vi.mock('@/lib/scouting/projects/store',()=>({listProjects:mocks.list,mutateProjects:mocks.mutate,localProjectStorage:()=>true}))
vi.mock('@/lib/scouting/projects/data',()=>({loadProjectResults:mocks.load,progressLabels:{completed:'Completed',not_started:'Not started',in_progress:'In progress',needs_review:'Needs review'}}))
import {GET,POST} from '../route'
const user={id:'00000000-0000-4000-8000-000000000001',isOperator:true}
function request(body:unknown,account=user.id,origin='http://localhost:3014'){return new Request('http://localhost:3014/api/internal/scouting-projects',{method:'POST',headers:{'Content-Type':'application/json','Origin':origin,'x-project-account':account},body:JSON.stringify(body)})}
beforeEach(()=>{vi.clearAllMocks();mocks.auth.mockResolvedValue({user});mocks.list.mockResolvedValue([])})
describe('scouting projects authorization',()=>{
 it('requires scouting access',async()=>{mocks.auth.mockResolvedValue(null);expect((await POST(request({}))).status).toBe(401);expect(mocks.list).not.toHaveBeenCalled()})
 it('rejects a changed account and cross-origin mutations',async()=>{
  expect((await POST(request({},'other'))).status).toBe(409)
  expect((await POST(request({},user.id,'https://other.example'))).status).toBe(403)
  expect(mocks.mutate).not.toHaveBeenCalled()
 })
 it('loads only the authenticated account and prevents opening another account’s project',async()=>{
  const res=await GET(new Request('http://localhost:3014/api/internal/scouting-projects',{headers:{'x-project-account':user.id}}))
  expect(res.status).toBe(200);expect(mocks.list).toHaveBeenCalledWith(user.id)
  expect((await POST(request({action:'results',id:'someone-elses-project'}))).status).toBe(404);expect(mocks.load).not.toHaveBeenCalled()
 })
 it('rejects malformed definitions before querying the catalog',async()=>{
  expect((await POST(request({action:'preview',definition:{match:'all',rules:[]}}))).status).toBe(400)
  expect(mocks.load).not.toHaveBeenCalled()
 })
 it('previews without saving and evaluates valid rules on every request',async()=>{
  mocks.load.mockResolvedValue({counts:{total:0},matches:[]})
  const body={action:'preview',definition:{match:'all',rules:[{field:'round',value:'final'}]}}
  expect((await POST(request(body))).status).toBe(200);expect((await POST(request(body))).status).toBe(200)
  expect(mocks.load).toHaveBeenCalledTimes(2);expect(mocks.mutate).not.toHaveBeenCalled()
 })
})

it('allows scoped staff to use only the project page and account-preference methods',async()=>{
 const {scouterRouteAllowed}=await import('@/lib/scouting-permissions')
 for(const viewer of [false,true]){
  expect(scouterRouteAllowed('/scouting/projects','GET',viewer)).toBe(true)
  expect(scouterRouteAllowed('/api/internal/scouting-projects','POST',viewer)).toBe(true)
  expect(scouterRouteAllowed('/api/internal/scouting-projects','DELETE',viewer)).toBe(false)
 }
})
it('allows a scouter to load a live share but forbids changing it or granting access',async()=>{
 mocks.auth.mockResolvedValue({user:{id:user.id,isScouter:true}})
 const id='shared-00000000-0000-4000-8000-000000000003'
 mocks.list.mockResolvedValue([{id,shared:true,name:'Finals',revision:1,match:'all',rules:[{field:'tier',value:'finals'}]}])
 mocks.load.mockResolvedValue({counts:{total:1},matches:[]})
 expect((await POST(request({action:'results',id}))).status).toBe(200)
 for(const action of ['share','revoke'])expect((await POST(request({action,id}))).status).toBe(403)
 expect((await POST(request({action:'delete',id,revision:1}))).status).toBe(400)
 expect(mocks.mutate).not.toHaveBeenCalled()
 mocks.list.mockResolvedValue([])
 expect((await POST(request({action:'results',id}))).status).toBe(404)
 expect(mocks.load).toHaveBeenCalledTimes(1)
})
