import {beforeEach,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({authenticate:vi.fn(),active:vi.fn(),audit:vi.fn(),schema:vi.fn(),query:vi.fn()}))
vi.mock('../access',()=>({authenticateMcp:mocks.authenticate,assertActiveGrant:mocks.active,auditMcp:mocks.audit,McpAccessError:class extends Error{status=401}}))
vi.mock('../data',()=>({sportsSchema:mocks.schema,querySports:mocks.query}))
import {POST,GET} from '../../../app/api/mcp/route'
function request(body:unknown,headers:Record<string,string>={}){return new Request('https://admin.padelnachos.com/api/mcp',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...headers},body:JSON.stringify(body)})}
beforeEach(()=>{vi.resetAllMocks();mocks.authenticate.mockResolvedValue({id:'grant',tokenHash:'hash'});mocks.active.mockResolvedValue(undefined);mocks.audit.mockResolvedValue(undefined);mocks.schema.mockResolvedValue({columns:[{table_name:'players'}]})})
it('negotiates MCP using the real SDK transport',async()=>{
 const r=await POST(request({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}}}))
 expect(r.status).toBe(200);expect((await r.json()).result.serverInfo.name).toBe('padelnachos-sports');expect(r.headers.get('cache-control')).toBe('no-store')
})
it('lists read-only tools and executes schema discovery',async()=>{
 const list=await POST(request({jsonrpc:'2.0',id:2,method:'tools/list'}));const tools=(await list.json()).result.tools
 expect(tools.map((t:{name:string})=>t.name)).toEqual(['sports_schema','query_sports']);expect(tools.every((t:{annotations:{readOnlyHint:boolean}})=>t.annotations.readOnlyHint)).toBe(true)
 const response=await POST(request({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'sports_schema',arguments:{}}}))
 expect((await response.json()).result.content[0].text).toContain('players');expect(mocks.active).toHaveBeenCalledTimes(2)
})
it('rejects foreign origins and oversized actual bodies',async()=>{
 expect((await POST(request({}, {origin:'https://evil.test'}))).status).toBe(403);expect(mocks.authenticate).not.toHaveBeenCalled()
 expect((await POST(request({payload:'x'.repeat(17000)}))).status).toBe(413);expect((await GET(new Request('https://admin.padelnachos.com/api/mcp'))).status).toBe(401)
})
it('does not return query results after revocation during execution',async()=>{
 mocks.query.mockResolvedValue({rows:[{name:'sensitive sports record'}]});mocks.active.mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('Revoked'))
 const response=await POST(request({jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'query_sports',arguments:{sql:'select * from players'}}}))
 const result=(await response.json()).result;expect(result.isError).toBe(true);expect(JSON.stringify(result)).not.toContain('sensitive sports record')
})
