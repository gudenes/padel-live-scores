import {beforeEach,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({query:vi.fn()}))
vi.mock('../../db',()=>({pgPool:()=>mocks}))
import {authenticateMcp,newToken,hashToken,assertActiveGrant} from '../access'
beforeEach(()=>vi.resetAllMocks())
it('creates high entropy tokens and only submits hashes for lookup',async()=>{
 const token=newToken();expect(token).toMatch(/^pn_mcp_[A-Za-z0-9_-]{43}$/);expect(newToken()).not.toBe(token)
 mocks.query.mockResolvedValueOnce({rows:[{id:'grant'}]})
 expect(await authenticateMcp(new Request('https://example.test',{headers:{authorization:`Bearer ${token}`}}))).toEqual({id:'grant',tokenHash:hashToken(token)})
 expect(mocks.query.mock.calls[0][1]).toEqual([hashToken(token)])
 expect(mocks.query.mock.calls[0][0]).toContain('revoked_at IS NULL AND expires_at>now()')
})
it('rejects absent credentials before touching the database',async()=>{
 await expect(authenticateMcp(new Request('https://example.test'))).rejects.toMatchObject({status:401});expect(mocks.query).not.toHaveBeenCalled()
})
it('rejects revoked/expired tokens and distinguishes quota exhaustion',async()=>{
 const request=()=>new Request('https://example.test',{headers:{authorization:`Bearer ${newToken()}`}})
 mocks.query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rowCount:0});await expect(authenticateMcp(request())).rejects.toMatchObject({status:401})
 mocks.query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rowCount:1});await expect(authenticateMcp(request())).rejects.toMatchObject({status:429})
})
it('rechecks revocation before returning results',async()=>{
 mocks.query.mockResolvedValue({rowCount:0});await expect(assertActiveGrant({id:'grant',tokenHash:'hash'})).rejects.toMatchObject({status:401})
})
