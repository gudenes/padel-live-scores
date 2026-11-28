import {Pool, type PoolClient} from 'pg'
import {validateSportsSql} from './sql'
let pool:Pool|undefined
export function sportsConnectionOptions(){
 if(!process.env.MCP_DATABASE_URL)throw Error('MCP database is not configured.')
 const url=new URL(process.env.MCP_DATABASE_URL)
 // pg URL SSL options override the ssl object. Always enforce verified TLS.
 for(const key of ['ssl','sslmode','sslrootcert','sslcert','sslkey','uselibpqcompat'])url.searchParams.delete(key)
 const ca=process.env.MCP_DATABASE_CA_CERT?.replace(/\\n/g,'\n')
 return {connectionString:url.toString(),ssl:{rejectUnauthorized:true,...(ca?{ca}:{})}}
}
function sportsPool(){
 const connection=sportsConnectionOptions()
 return pool??=new Pool({...connection,max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:30000})
}
async function read<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await sportsPool().connect()
 let destroy=false
 try{
  // Fail closed if someone accidentally supplies the privileged app URL.
  const identity=await client.query('SELECT current_user AS name')
  if(identity.rows[0]?.name!=='sports_mcp_login')throw Error('MCP requires its dedicated database login.')
  await client.query('BEGIN READ ONLY')
  await client.query('SET LOCAL ROLE sports_mcp_reader')
  await client.query("SET LOCAL search_path=sports_mcp,pg_catalog")
  await client.query("SET LOCAL statement_timeout='6s'")
  await client.query("SET LOCAL lock_timeout='1s'")
  await client.query("SET LOCAL work_mem='4MB'")
  const result=await fn(client)
  await client.query('COMMIT')
  return result
 }catch(error){try{await client.query('ROLLBACK')}catch{destroy=true}throw error}
 finally{client.release(destroy)}
}
async function columns(client:PoolClient){
 return (await client.query(`SELECT table_name,column_name,data_type FROM information_schema.columns WHERE table_schema='sports_mcp' ORDER BY table_name,ordinal_position`)).rows as {table_name:string;column_name:string;data_type:string}[]
}
export async function sportsSchema(){return read(async client=>({
 columns:await columns(client),
 guidance:'Use unqualified table names. One SELECT; joins, subqueries, aggregates, CASE, ORDER BY, LIMIT and OFFSET supported. No CTEs, UNION, window functions or arbitrary functions. Join player IDs and match_id/tournament_id; discover columns first. Results cap at 200 rows; paginate with a stable unique ORDER BY and OFFSET. NULL means unavailable. Operator scouting data is observation data, separate from official scores. Data coverage varies.',
}))}
export async function querySports(sql:string){
 return read(async client=>{
  const available=await columns(client)
  const safe=validateSportsSql(sql,new Set(available.map(c=>c.table_name)))
  const result=await client.query(`SELECT * FROM (${safe}) AS mcp_result LIMIT 201`)
  const rows=result.rows.slice(0,200)
  if(Buffer.byteLength(JSON.stringify(rows))>256_000)throw Error('Result too large. Select fewer columns or fewer rows.')
  return {rows,truncated:result.rows.length>200,limit:200}
 })
}
