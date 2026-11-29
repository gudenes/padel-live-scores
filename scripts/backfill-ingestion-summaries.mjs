// DATABASE_URL must be supplied by the operator; no raw URLs/errors are logged.
import pg from 'pg'
const hours = Number(process.argv[2] ?? 168)
if (!Number.isInteger(hours) || hours < 1 || hours > 168) throw new Error('Expected 1–168 hours')
const u = new URL(process.env.DATABASE_URL)
const client = new pg.Client({host:u.hostname, port:Number(u.port||5432),database:u.pathname.slice(1),
  user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000})
await client.connect()
try {
  await client.query("set statement_timeout = '30s'")
  const end = Math.floor(Date.now()/3600000)*3600000
  let failed = 0
  for(let i=0;i<hours;i++) {
    const hour = new Date(end-i*3600000).toISOString()
    const start = Date.now()
    try { await client.query('select public.refresh_ingestion_hour($1)',[hour]) }
    catch(error) { failed++; console.error(JSON.stringify({hour,code:error.code})); continue }
    if(i%12===0 || i===hours-1) console.log(JSON.stringify({completed:i+1,hours,ms:Date.now()-start}))
  }
  if(failed) throw new Error(`${failed} hours failed; rerun to retry`)
} finally {await client.end()}
