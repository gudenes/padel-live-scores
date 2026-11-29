import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
it('rolls up PostgreSQL rows idempotently and incorporates late completions', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create schema padelgod; create role anon; create role authenticated; create role service_role;
      create table padelgod.scrape_jobs(id int primary key, started_at timestamptz, target_url text, job_type text,
        status text, duration_ms int, error_message text);`)
    await db.exec(readFileSync(new URL('../../../../../supabase/migrations/20261129170000_ingestion_hourly_summaries.sql', import.meta.url), 'utf8'))
    const hour = new Date(Math.floor(Date.now()/3600000)*3600000-3600000).toISOString()
    await db.query(`insert into padelgod.scrape_jobs values
      (1,$1,'https://www.padelfip.com/a','profile','success',100,null),
      (2,$1,'https://www.padelfip.com/a','profile','failed',200,'403 secret-token'),
      (3,$1,'https://widget.matchscorerlive.com/a','draw','running',null,null),
      (4,$1,'https://unrelated.example/a','draw','success',100,null)`, [hour])
    await db.query('select public.refresh_ingestion_hour($1)', [hour])
    await db.query('select public.refresh_ingestion_hour($1)', [hour])
    let snapshot = (await db.query<any>('select * from padelgod.ingestion_hourly_summaries')).rows[0]
    expect(snapshot.pending).toBe(true)
    expect(snapshot.rows.reduce((n:number,r:any)=>n+r.runs,0)).toBe(3)
    expect(snapshot.rows.find((r:any)=>r.status==='failed').reason).toBe('Access blocked / HTTP 403')
    expect(JSON.stringify(snapshot.rows)).not.toContain('secret-token')
    await db.exec("update padelgod.scrape_jobs set status='success',duration_ms=500 where id=3")
    await db.query('select public.refresh_ingestion_hour($1)', [hour])
    snapshot = (await db.query<any>('select * from padelgod.ingestion_hourly_summaries')).rows[0]
    expect(snapshot.pending).toBe(false)
    expect(snapshot.rows.find((r:any)=>r.feed==='crionet')).toMatchObject({status:'success',runs:1,duration_total:500,duration_count:1})
    const emptyHour = new Date(Date.parse(hour)-3600000).toISOString()
    await db.query('select public.refresh_ingestion_hour($1)', [emptyHour])
    expect((await db.query<any>('select rows from padelgod.ingestion_hourly_summaries where hour=$1',[emptyHour])).rows[0].rows).toEqual([])
    await expect(db.query("select public.refresh_ingestion_hour(now()-interval '10 days')")).rejects.toThrow('Hour outside')
  } finally { await db.close() }
}, 30_000)
