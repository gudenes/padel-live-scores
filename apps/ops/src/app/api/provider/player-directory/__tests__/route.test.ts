import {createHmac,randomUUID} from 'node:crypto'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
const query=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/db',()=>({pgPool:()=>({query})}))
import {POST} from '../route'

const secret='test-directory-secret-'.repeat(2)
function request(fields: Record<string,unknown>, key=secret) {
  const iat=Math.floor(Date.now()/1000)
  const body=JSON.stringify({aud:'padellabs-admin-player-directory',nonce:randomUUID(),iat,exp:iat+20,...fields})
  return new Request('https://admin.test/api/provider/player-directory',{method:'POST',body,
    headers:{'X-Hub-Signature':createHmac('sha256',key).update(body).digest('hex')}})
}
describe('Hub directory',()=>{
  beforeEach(()=>{vi.stubEnv('HUB_DIRECTORY_SECRET',secret);query.mockReset()})
  afterEach(()=>vi.unstubAllEnvs())
  it('authenticates and checks freshness before reading Admin',async()=>{
    for(const req of [request({},'wrong'),request({exp:0}),request({aud:'another-service'})]) {
      expect((await POST(req)).status).toBe(401)
    }
    expect(query).not.toHaveBeenCalled()
  })
  it('pages all players and normalizes name searches',async()=>{
    query.mockResolvedValue({rows:Array.from({length:21},(_,id)=>({id}))})
    const response=await POST(request({query:'Martín',page:2}))
    const data=await response.json()
    expect(data.players).toHaveLength(20);expect(data.more).toBe(true)
    expect(query.mock.calls[0][1]).toEqual(['martin',21,20])
    expect(response.headers.get('Cache-Control')).toContain('no-store')
  })
  it('resolves canonical IDs in a bounded read',async()=>{
    const id=randomUUID()
    query.mockResolvedValue({rows:[{id,name:'Player'}]})
    expect((await (await POST(request({ids:[id]}))).json()).players[0].id).toBe(id)
    expect(query.mock.calls[0][1]).toEqual([[id]])
    expect((await POST(request({ids:['bad']}))).status).toBe(400)
    expect(query).toHaveBeenCalledTimes(1)
  })
})
