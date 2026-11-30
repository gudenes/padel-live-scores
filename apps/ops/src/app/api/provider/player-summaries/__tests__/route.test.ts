import {it,expect,vi,beforeEach} from 'vitest'
import {createHmac} from 'node:crypto'
const mocks=vi.hoisted(()=>({load:vi.fn()}))
vi.mock('@/lib/scouting/intelligence/provider-data',()=>({providerSummaries:mocks.load}))
import {POST} from '../route'
const id='6b0803c4-f0d8-4b26-bcce-853f6089c72f',secret='local-only-provider-secret-'.repeat(2)
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('HUB_PROVIDER_SECRET',secret)})
it('denies absent/forged credentials before reading any records',async()=>{
 const r=await POST(new Request('https://admin.test/api/provider/player-summaries',{method:'POST',body:'{}',headers:{'X-Admin':'true','X-Hub-Signature':'0'.repeat(64)}}));expect(r.status).toBe(401);expect(mocks.load).not.toHaveBeenCalled()
})
it('rejects oversized streamed payload even without a content-length header',async()=>{const r=await POST(new Request('https://admin.test/api/provider/player-summaries',{method:'POST',body:'x'.repeat(65537)}));expect(r.status).toBe(413);expect(mocks.load).not.toHaveBeenCalled()})
it('returns scoped summaries with private/no-store and never exposes upstream errors',async()=>{
 const now=Math.floor(Date.now()/1000),scope={v:1,aud:'padelnachos-player-provider',iss:'vision-hub',iat:now,exp:now+20,nonce:id,actor:'coach',organization:id,team:id,year:'2026',players:[{id,matches:[]}]},body=JSON.stringify(scope),signature=createHmac('sha256',secret).update(body).digest('hex')
 const req=()=>new Request('https://admin.test/api/provider/player-summaries',{method:'POST',body,headers:{'X-Hub-Signature':signature}})
 mocks.load.mockResolvedValue([{canonicalId:id}]);const r=await POST(req());expect(r.status).toBe(200);expect(r.headers.get('Cache-Control')).toBe('private, no-store');expect(mocks.load).toHaveBeenCalledWith(scope)
 mocks.load.mockRejectedValue(Error('private connection details'));const failed=await POST(req());expect(failed.status).toBe(503);expect(await failed.text()).not.toContain('private connection')
})
