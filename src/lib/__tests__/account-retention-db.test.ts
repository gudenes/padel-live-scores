import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { assignCodeSql, inviterSql, optInSql, summarySql } from '../account-queries'

const db = new PGlite()
const owner = '00000000-0000-4000-8000-000000000001'
const friend = '00000000-0000-4000-8000-000000000002'
const privateTables = ['profiles', 'user_bookmarks', 'user_badges', 'user_activity_log', 'match_ratings', 'feature_interest']
const migrate = (name: string) => db.exec(readFileSync('supabase/migrations/' + name + '.sql', 'utf8'))
const batch = 'select public.prune_expired_raw_payloads(now(), $1) as removed'

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table profiles(id uuid primary key, display_name text, avatar_url text, preferred_country text,
      referral_code text unique, referred_by uuid, login_streak int, longest_streak int);
    create table user_bookmarks(user_id uuid, bookmark_type text);
    create table user_badges(user_id uuid);
    create table user_activity_log(user_id uuid, action text);
    create table match_ratings(user_id uuid, device_id text, rating int);
    create table feature_interest(user_id uuid, feature_key text, unique(user_id, feature_key));
    create table articles(id int, title text, source_name text, source_icon text, source_key text, url text,
      image_url text, snippet text, language text, published_at timestamptz, category text, tags text[],
      click_count int, source_weight numeric, status text, favicon_url text, snippet_translations jsonb,
      title_translations jsonb, summary_md text, summary_translations jsonb, enrichment_status text,
      source_body text, enrichment_error text);
    create table highlights(id int, youtube_id text, title text, channel_name text, thumbnail_url text,
      duration text, view_count int, published_at timestamptz, tournament_id uuid, category text,
      tags text[], status text, allowed_countries text[], blocked_countries text[], like_count int,
      comment_count int, description text, channel_quality_score real);
    grant all on all tables in schema public to anon, authenticated, service_role;
    create policy "Public profile read" on profiles for select using (true);
    insert into profiles(id, display_name, referred_by, login_streak) values
      ('${owner}', 'Player', null, 3), ('${friend}', 'Friend', '${owner}', 9);
    insert into user_bookmarks values ('${owner}','player'), ('${owner}','match'), ('${friend}','tournament');
    insert into user_badges values ('${owner}'), ('${friend}');
    insert into user_activity_log values ('${owner}','article_click'), ('${owner}','share'), ('${friend}','video_play');
    insert into match_ratings values ('${owner}',null,4);
    insert into articles(id,status,published_at) values
      (1,'active',now()),(2,'hidden',now()),(3,'active',now()+interval '1 day');
    insert into highlights(id,status,published_at) select id,status,published_at from articles;

    create schema padelgod;
    create table padelgod.scrape_jobs(id uuid primary key);
    create table padelgod.raw_payloads(id uuid primary key default gen_random_uuid(),
      captured_at timestamptz, body text, scrape_job_id uuid references padelgod.scrape_jobs on delete cascade);
    alter table padelgod.raw_payloads enable row level security;
    grant usage on schema padelgod to service_role;
    grant all on all tables in schema padelgod to service_role;
    insert into padelgod.scrape_jobs values ('${owner}');
    insert into padelgod.raw_payloads(captured_at,body,scrape_job_id)
      select now()-interval '30 days','old','${owner}' from generate_series(1,501);
    insert into padelgod.raw_payloads(captured_at,body) values
      (now()-interval '13 days','fresh'),(now(),'today'),(null,'unknown');
  `)
  for (let i = 0; i < 2; i++) {
    await migrate('20261220120000_protect_account_and_feed_tables')
    await migrate('20261220121000_bounded_raw_payload_prune')
  }
}, 30_000)

afterAll(async () => { await db.close() })

it.each(['anon','authenticated'])('limits %s to published fields and blocks writes and cleanup', async role => {
  await db.exec('set role ' + role)
  try {
    for (const table of privateTables) {
      await expect(db.query('select * from ' + table)).rejects.toMatchObject({code: '42501'})
      await expect(db.query('delete from ' + table)).rejects.toMatchObject({code: '42501'})
    }
    for (const table of ['articles','highlights']) {
      expect((await db.query('select id from ' + table)).rows).toEqual([{id: 1}])
      await expect(db.query("update " + table + " set status='active'")).rejects.toMatchObject({code:'42501'})
    }
    await expect(db.query('select source_body from articles')).rejects.toMatchObject({code:'42501'})
    await expect(db.query(batch,[250])).rejects.toMatchObject({code:'42501'})
  } finally { await db.exec('reset role') }
})

it('preserves service writes, scoped profile counters and idempotent referral and opt-in actions', async () => {
  await db.exec('set role service_role')
  try {
    await db.exec("insert into match_ratings values (null, 'anonymous-device', 5)")
    await db.query(assignCodeSql,[owner,'FIRST1'])
    await db.query(assignCodeSql,[owner,'LATER2'])
    await db.query(optInSql,[owner])
    await db.query(optInSql,[owner])
    expect((await db.query(summarySql,[owner])).rows).toEqual([{
      id: owner, display_name:'Player', avatar_url:null, preferred_country:null, referralCode:'FIRST1',
      badgeCount:1, geniusInterest:true,
      counts:{playerFollowCount:1,tournamentFollowCount:0,matchBookmarkCount:1,ratingCount:1,
        articleClickCount:1,videoPlayCount:0,shareCount:1,referralCount:1,loginStreak:3,longestStreak:0},
    }])
    expect((await db.query(inviterSql,['FIRST1',owner])).rows).toEqual([])
    expect((await db.query(inviterSql,['FIRST1',null])).rows).toEqual([{display_name:'Player',avatar_url:null}])
    expect((await db.query('select count(*)::int as n from feature_interest')).rows).toEqual([{n:1}])
  } finally { await db.exec('reset role') }
})

it('bounds tied timestamps, clamps future cutoffs, preserves jobs and supports rollback and resume', async () => {
  await db.exec('set role service_role')
  try {
    for (const limit of [0,501,null]) {
      await expect(db.query(batch,[limit])).rejects.toMatchObject({code:'22023'})
    }
    await db.exec('begin')
    expect((await db.query(batch,[250])).rows).toEqual([{removed:250}])
    await db.exec('rollback')
    expect((await db.query(batch,[500])).rows).toEqual([{removed:500}])
    expect((await db.query(batch,[500])).rows).toEqual([{removed:1}])
    expect((await db.query(batch,[500])).rows).toEqual([{removed:0}])
    expect((await db.query('select body from padelgod.raw_payloads order by body')).rows)
      .toEqual([{body:'fresh'},{body:'today'},{body:'unknown'}])
    expect((await db.query('select id from padelgod.scrape_jobs')).rows).toEqual([{id:owner}])
  } finally { await db.exec('reset role') }
})
