import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {z} from 'zod'
import {sportsSchema,querySports} from './data'
import {assertActiveGrant,auditMcp,type McpGrant} from './access'
export function createSportsServer(grant:McpGrant){
 const server=new McpServer({name:'padelnachos-sports',version:'1.0.0'})
 async function run(name:string,fn:()=>Promise<unknown>){
  try{
   await assertActiveGrant(grant)
   await auditMcp(grant.id,`${name}.started`)
   const result=await fn()
   // Do not return an in-flight result after revocation has committed.
   await assertActiveGrant(grant)
   await auditMcp(grant.id,`${name}.completed`)
   return {content:[{type:'text' as const,text:JSON.stringify(result)}]}
  }catch{
   await auditMcp(grant.id,`${name}.failed`).catch(()=>{})
   return {isError:true,content:[{type:'text' as const,text:'Request failed. Check access, query syntax and available columns. Use one SELECT over listed sports tables, with fewer rows/columns or a simpler query. If schema discovery also fails, ask the administrator to check MCP database setup.'}]}
  }
 }
 const annotations={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
 server.registerTool('sports_schema',{description:'Discover all available sports tables, columns and SQL guidance. Call before querying.',inputSchema:{},annotations},()=>run('schema',sportsSchema))
 server.registerTool('query_sports',{description:'Execute one read-only PostgreSQL SELECT over the discovered sports tables. Joins and aggregates supported; at most 200 rows and 256 KB. Paginate with ORDER BY and OFFSET. No writes, CTEs or arbitrary functions.',inputSchema:{sql:z.string().min(1).max(6000)},annotations},({sql})=>run('query',()=>querySports(sql)))
 return server
}
