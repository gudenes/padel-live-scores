import {beforeEach,it,expect,vi} from 'vitest'
import {createHmac} from 'node:crypto'
import {Readable} from 'node:stream'
const mocks=vi.hoisted(()=>({query:vi.fn(),send:vi.fn()}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query:mocks.query})}))
vi.mock('@/lib/match-video-storage',()=>({videoStorage:()=>({Bucket:'private',client:{send:mocks.send}})}))
import {relayMovement} from '../movement-relay'
import {POST} from '@/app/api/provider/movement/route'
const playerId='11111111-1111-4111-8111-111111111111',matchId='22222222-2222-4222-8222-222222222222',analysisId='33333333-3333-4333-8333-333333333333'
const now=Math.floor(Date.now()/1000),secret='a'.repeat(40)
const scope={v:1 as const,aud:'padelnachos-player-provider',iss:'vision-hub',iat:now,exp:now+20,nonce:playerId,actor:'coach',organization:playerId,team:matchId,year:'2026',players:[{id:playerId,matches:[matchId]}]}
const input={playerId,matchId,analysisId,resource:'movement-001.json'}
const record={result:{viewer:{prefix:`analysis/${analysisId}/attempt/viewer/`,manifest:{start:64,chunks:71,movement:{version:1}}}}}
function request(value:any,signature?:string){const body=JSON.stringify(value);return new Request('https://admin.padelnachos.com/api/provider/movement',{method:'POST',body,headers:{'X-Hub-Signature':signature??createHmac('sha256',secret).update(body).digest('hex')}})}
beforeEach(()=>{vi.stubEnv('HUB_MOVEMENT_RELAY_SECRET',secret);mocks.query.mockReset().mockResolvedValue({rows:[record]});mocks.send.mockReset().mockImplementation(async()=>({ContentLength:2,Body:Readable.from([Buffer.from('{}')])}))})
it('serves only the stored analysis path after matching the signed player and match',async()=>{
 const response=await POST(request({...scope,...input}));expect(response.status).toBe(200);expect(await response.json()).toEqual({});expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(mocks.query.mock.calls[0][1]).toEqual([analysisId,matchId,playerId,'2026-01-01','2027-01-01']);expect(mocks.send.mock.calls[0][0].input.Key).toBe(record.result.viewer.prefix+input.resource)
})
it('rejects changed team, forged signature, and expired grants before database or storage access',async()=>{
 const body={...scope,...input},sig=createHmac('sha256',secret).update(JSON.stringify(body)).digest('hex')
 for(const req of [request({...body,team:analysisId},sig),request(body,'0'.repeat(64)),request({...body,iat:now-30,exp:now-10})])expect((await POST(req)).status).toBe(401)
 expect(mocks.query).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled()
})
it('rejects ungranted matches and caller paths without touching storage',async()=>{
 for(const bad of [{...input,matchId:analysisId},{...input,resource:'../secret.json'},{...input,resource:'manifest.json'}])await expect(relayMovement(scope,bad,new AbortController().signal)).rejects.toThrow()
 expect(mocks.query).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled()
})
it('rejects absent cross-match analyses and out-of-range chunks',async()=>{
 mocks.query.mockResolvedValueOnce({rows:[]});await expect(relayMovement(scope,input,new AbortController().signal)).rejects.toThrow()
 await expect(relayMovement(scope,{...input,resource:'movement-999.json'},new AbortController().signal)).rejects.toThrow()
 expect(mocks.send).not.toHaveBeenCalled()
})
it('rejects oversized and incomplete storage responses',async()=>{
 mocks.send.mockResolvedValueOnce({ContentLength:25*1024*1024,Body:Readable.from([])})
 await expect(relayMovement(scope,input,new AbortController().signal)).rejects.toThrow()
 mocks.send.mockResolvedValueOnce({ContentLength:10,Body:Readable.from([Buffer.from('{}')])})
 await expect(relayMovement(scope,input,new AbortController().signal)).rejects.toThrow()
})
