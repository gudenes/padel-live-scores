import {beforeEach,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({query:vi.fn(),release:vi.fn(),connect:vi.fn()}))
vi.mock('pg',()=>({Pool:class{connect=mocks.connect}}))
import {querySports,sportsConnectionOptions} from '../data'
beforeEach(()=>{
 vi.resetAllMocks();vi.stubEnv('MCP_DATABASE_URL','postgresql://sports_mcp_login:fake@localhost/test')
 mocks.connect.mockResolvedValue({query:mocks.query,release:mocks.release})
 mocks.query.mockImplementation(async(sql:string)=>{
  if(sql==='SELECT current_user AS name')return {rows:[{name:'sports_mcp_login'}]}
  if(sql.includes('information_schema.columns'))return {rows:[{table_name:'players',column_name:'name',data_type:'text'}]}
  if(sql.startsWith('SELECT * FROM ('))return {rows:[{name:'Player'}]}
  return {rows:[]}
 })
})
it('uses a read-only transaction, limited role, timeout and capped result then releases',async()=>{
 expect(await querySports('select name from players')).toEqual({rows:[{name:'Player'}],truncated:false,limit:200})
 const calls=mocks.query.mock.calls.map(c=>c[0])
 expect(calls).toContain('BEGIN READ ONLY');expect(calls).toContain('SET LOCAL ROLE sports_mcp_reader');expect(calls).toContain("SET LOCAL statement_timeout='6s'")
 expect(calls.find(s=>s.startsWith('SELECT * FROM ('))).toMatch(/LIMIT 201$/)
 expect(calls.at(-1)).toBe('COMMIT');expect(mocks.release).toHaveBeenCalledWith(false)
})
it('refuses a privileged database identity before running user SQL',async()=>{
 mocks.query.mockResolvedValueOnce({rows:[{name:'postgres'}]})
 await expect(querySports('select name from players')).rejects.toThrow('dedicated database login')
 expect(mocks.query.mock.calls.some(c=>c[0].startsWith('SELECT * FROM ('))).toBe(false)
 expect(mocks.release).toHaveBeenCalled()
})
it('rolls back rejected SQL and does not execute it',async()=>{
 await expect(querySports('select * from users')).rejects.toThrow()
 expect(mocks.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK')
 expect(mocks.query.mock.calls.some(c=>c[0].startsWith('SELECT * FROM ('))).toBe(false)
})
it('fails closed when the dedicated database URL is absent',async()=>{
 vi.stubEnv('MCP_DATABASE_URL','');await expect(querySports('select name from players')).rejects.toThrow('not configured');expect(mocks.connect).not.toHaveBeenCalled()
})

it('enforces TLS verification even when URL parameters try to disable it',()=>{
 vi.stubEnv('MCP_DATABASE_URL','postgresql://sports_mcp_login:fake@localhost/test?sslmode=disable&ssl=false')
 vi.stubEnv('MCP_DATABASE_CA_CERT','test-ca')
 const options=sportsConnectionOptions()
 expect(options.ssl).toEqual({rejectUnauthorized:true,ca:'test-ca'})
 expect(options.connectionString).not.toContain('ssl')
})
