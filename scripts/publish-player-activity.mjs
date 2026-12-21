// Publisher for approved evidence, never scraped entries or an HTML export.
// Dry-run by default. Keep all replacement and validation in one transaction.
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const layout = {
  editions: 'edition_id integer,tournament_id uuid,tournament text,starts_on date,tour text,tier text,source_url text',
  profiles: 'profile_id integer,player_id uuid,player text,category text,country text,verified_fip_id text,activity_url text',
  player_links: 'player_id uuid,profile_id integer',
  decisions: 'profile_id integer,edition_id integer,basis text,source_url text',
  reviews: 'match_id uuid,match_code text,decision text,expected_status text,expected_winner integer,expected_ids uuid[],reason text,source_url text',
}
function source(s) {
  const u = new URL(s)
  assert(u.protocol==='https:' && ['www.padelfip.com','padelfip.com','widget.matchscorerlive.com'].includes(u.hostname)
    && !u.username && !u.password && !u.port, 'Expected a public FIP evidence URL')
}
export function validate(data) {
  const {season,through_date,expected} = data
  assert(Number.isInteger(season) && /^\d{4}-\d{2}-\d{2}$/.test(through_date) && through_date.startsWith(season+'-'))
  for (const k of Object.keys(layout)) assert(Array.isArray(data[k]),k)
  for (const k of ['profiles','editions','decisions']) assert(data[k].length>0)
  const unique=(rows,key)=>assert.equal(new Set(rows.map(key)).size,rows.length,'Duplicate key in approved evidence')
  unique(data.editions,x=>x.edition_id)
  unique(data.profiles,x=>x.profile_id)
  unique(data.player_links,x=>x.player_id)
  unique(data.decisions,x=>[x.profile_id,x.edition_id].join('/'))
  unique(data.reviews,x=>x.match_id)
  const counted=['scored_match','scored_draw','fip_activity','fip_result']
  const reasons=new Set([...counted,'no_play','replacement','walkover_only'])
  assert(data.decisions.every(d=>reasons.has(d.basis)),'Unsupported participation evidence')
  assert.equal(data.decisions.filter(d=>counted.includes(d.basis)).length,expected.starts)
  for (const e of data.editions) {
    assert(e.starts_on.startsWith(season+'-') && e.starts_on<=through_date && ['Premier Padel','FIP Tour'].includes(e.tour))
    if(e.source_url)source(e.source_url)
  }
  for(const p of data.profiles) {
    if(p.activity_url)source(p.activity_url)
    if(p.verified_fip_id)assert(/^P\d+$/.test(p.verified_fip_id))
  }
  for(const row of data.decisions)if(row.source_url)source(row.source_url)
  for(const row of data.reviews){
    source(row.source_url)
    const ids=row.expected_ids.filter(Boolean)
    assert.equal(row.expected_ids.length,4)
    assert.equal(new Set(ids).size,ids.length,'Duplicate player in reviewed match')
    if(['played','retired'].includes(row.decision))assert.equal(ids.length,4)
  }
  assert(expected.starts>0 && expected.profiles===data.profiles.length && expected.editions===data.editions.length)
}
export async function publish(client,data) {
  validate(data)
  const {season,through_date,expected} = data
  await client.query('SELECT pg_advisory_xact_lock(663418,$1)',[season])
  const prior=(await client.query('SELECT through_date::text AS cutoff,published_at::text AS revision FROM activity_review.releases WHERE season=$1 FOR UPDATE',[season])).rows[0]
  assert.equal(prior?.revision??null,data.replaces??null,'Supply the current revision when replacing a season')
  if(prior){
    assert(through_date>=prior.cutoff,'Cutoff cannot move backwards')
    const retained=new Set(data.reviews.map(row=>row.match_id))
    const {rows}=await client.query('SELECT match_id FROM activity_review.reviews WHERE season=$1',[season])
    assert(rows.every(row=>retained.has(row.match_id)),'Reconcile previously reviewed matches before replacing the season')
  }
  for(const table of ['releases',...Object.keys(layout).reverse()])
    await client.query('DELETE FROM activity_review.'+table+' WHERE season=$1',[season])
  for (const [table,types] of Object.entries(layout)) {
    const cols=types.split(',').map(d=>d.split(' ')[0]).join(',')
    for(let i=0;i<data[table].length;i+=4000){
      const batch=data[table].slice(i,i+4000)
      await client.query('INSERT INTO activity_review.'+table+'(season,'+cols+') SELECT $1,'+cols+
        ' FROM jsonb_to_recordset($2::jsonb) AS d('+types+')',[season,JSON.stringify(batch)])
    }
  }
  await client.query('INSERT INTO activity_review.releases(season,through_date) VALUES ($1,$2)',[season,through_date])
  const result=(await client.query(`SELECT count(*)::int profiles,sum(tournaments)::int starts,
    count(*) FILTER(WHERE tournaments>=22 AND category='men')::int men22,
    count(*) FILTER(WHERE tournaments>=22 AND category='women')::int women22,
    count(distinct profile_id)::int unique_profiles,
    (SELECT count(distinct edition_id)::int FROM sports_mcp.player_tournament_starts WHERE season=$1) editions
    FROM sports_mcp.player_tournament_totals WHERE season=$1`,[season])).rows[0]
  for(const k of ['profiles','starts','men22','women22','editions'])assert.equal(result[k],expected[k],k)
  assert.equal(result.unique_profiles,result.profiles)
  const bad=(await client.query(`SELECT 1 FROM activity_review.profiles p
    LEFT JOIN activity_review.player_links l USING(season,player_id,profile_id)
    WHERE p.season=$1 AND l.player_id IS NULL
    UNION ALL SELECT 1 FROM sports_mcp.player_identity_links WHERE season=$1 AND code_conflict
    UNION ALL SELECT 1 FROM sports_mcp.fip_match_reviews WHERE season=$1 AND source_changed
    LIMIT 1`,[season])).rowCount
  assert.equal(bad,0,'Missing canonical link or mismatched identity or match')
  return result
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {Client}=createRequire(import.meta.url)('pg')
  const data=JSON.parse(await readFile(process.argv[2],'utf8'))
  const apply=process.argv[3]==='--apply'
  const db=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000})
  try{
    await db.connect()
    await db.query('BEGIN')
    await db.query("SET LOCAL lock_timeout='4s'")
    const counts=await publish(db,data)
    await db.query(apply?'COMMIT':'ROLLBACK')
    console.log(apply?'Published':'Dry run rolled back',counts)
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{await db.end()}
}
