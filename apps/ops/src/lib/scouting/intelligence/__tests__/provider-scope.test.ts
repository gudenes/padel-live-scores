import {it,expect} from 'vitest'
import {createHmac} from 'node:crypto'
import {verifyProviderScope} from '../provider-scope'
const secret='local-test-secret-'.repeat(3),id='6b0803c4-f0d8-4b26-bcce-853f6089c72f'
const valid={v:1,aud:'padelnachos-player-provider',iss:'vision-hub',iat:100,exp:120,nonce:id,actor:'coach',organization:id,team:id,year:'2026',players:[{id,matches:[]}]}
const sign=(s:unknown)=>{const body=JSON.stringify(s);return [body,createHmac('sha256',secret).update(body).digest('hex')] as const}
it('accepts only correctly signed bounded actor scopes',()=>{const [body,sig]=sign(valid);expect(verifyProviderScope(body,sig,secret,110).players).toHaveLength(1);expect(()=>verifyProviderScope(body+' ',sig,secret,110)).toThrow();expect(()=>verifyProviderScope(body,sig,'',110)).toThrow()})
it('rejects expired, oversized TTL, wrong audience and duplicate players',()=>{
 for(const s of [{...valid,exp:110},{...valid,exp:121},{...valid,iat:115},{...valid,aud:'other'},{...valid,players:[...valid.players,...valid.players]},{...valid,players:[{id,matches:['not-a-uuid']}]}]){const [body,sig]=sign(s);expect(()=>verifyProviderScope(body,sig,secret,110)).toThrow()}
})
