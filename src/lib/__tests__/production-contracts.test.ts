import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'

const db = new PGlite()
const migration = (name: string) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8')
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const rows = async (q: string) => (await db.query(q)).rows

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema padelgod;
    create table tournaments(id uuid primary key, starts_at timestamptz, ends_at timestamptz);
    create table players(id uuid primary key, category text, points int, tier text);
    create table matches(id uuid primary key, tournament_id uuid, scheduled_at timestamptz,
      started_at timestamptz, status text, winner_pair int, pair1_player1_id uuid,
      pair1_player2_id uuid, pair2_player1_id uuid, pair2_player2_id uuid);
    create table coaches(id uuid primary key, display_name text, slug text, country text,
      avatar_url text, status text, merged_into uuid, private_note text);
    create table player_coaches(player_id uuid, coach_id uuid, position smallint);
    alter table coaches enable row level security;
    alter table player_coaches enable row level security;
    create table padelgod.entry_list_snapshots(id uuid default gen_random_uuid(), scrape_job_id uuid,
      tournament_id uuid, category text, draw_type text default 'main_draw', fip_id text,
      name text, seed integer, partner_name text, captured_at timestamptz);
    create table ops_events(started_at timestamptz not null);
    create function auto_disable_dead_sources(double precision) returns void language sql as 'select 1';
    create table articles(id uuid primary key, status text, published_at timestamptz);
    create table highlights(like articles including all);
    insert into players values ('${id(1)}','men',20,'pro');
    insert into tournaments values ('${id(2)}','2026-01-01','2026-12-31');
    insert into coaches values ('${id(3)}','Alex','alex','ES','image','verified',null,'secret'),
      ('${id(4)}','Private','private',null,null,'rejected',null,'secret'),
      ('${id(5)}','Former','former',null,null,'merged','${id(3)}','secret');
    insert into player_coaches values ('${id(1)}','${id(3)}',1), ('${id(1)}','${id(4)}',2);
  `)
  await db.exec(migration('20261126090000_player_season_stats'))
  await db.exec('grant execute on function sync_player_season_match(uuid) to anon,authenticated')
  for (const name of [
    '20261220163000_latest_enrollment',
    '20261220163100_coach_and_season_permissions',
    '20261220163300_event_time_and_feed_metrics',
  ])
    await db.exec(migration(name))
}, 30000)

afterAll(() => db.close())

it('picks the latest scrape before identity, preserving withdrawals, categories, ties and accents', async () => {
  await db.exec(`
    insert into padelgod.entry_list_snapshots(scrape_job_id,tournament_id,category,fip_id,name,captured_at)
    values ('${id(10)}','${id(2)}','men','fip-A','Al','2026-02-01'),
      ('${id(11)}','${id(2)}','men','B','Al','2026-02-02'),
      ('${id(12)}','${id(2)}','men','fip-C','Chris','2026-02-02'),
      ('${id(13)}','${id(2)}','women',null,'Lúcia-Díaz','2026-02-01');
  `)
  const entries = (fip: string, name: string) =>
    rows(`select name from latest_player_entries(${fip},'${name}','2026-01-01')`)
  expect(await entries("'A'", 'al')).toEqual([])
  expect(await entries("'B'", 'al')).toEqual([])
  expect(await entries("'C'", 'chris')).toEqual([{ name: 'Chris' }])
  expect(await entries('null', 'lucia diaz')).toEqual([{ name: 'Lúcia-Díaz' }])
  expect(await entries("'D'", 'lucia diaz')).toEqual([])
  expect(await rows("select * from latest_player_entries('C',null,'2027-01-01')")).toEqual([])
})

it.each(['anon', 'authenticated'])('limits %s to the public coach projection', async (role) => {
  await db.exec('set role ' + role)
  try {
    expect(await rows('select slug, total_points::int from coach_rankings_public')).toEqual([
      { slug: 'alex', total_points: 20 },
    ])
    expect(await rows('select * from coach_slug_redirects')).toEqual([
      { old_slug: 'former', new_slug: 'alex' },
    ])
    expect(await rows('select display_name from player_coaches_public')).toEqual([{ display_name: 'Alex' }])
    await expect(rows('select private_note from coaches')).rejects.toThrow()
    await expect(rows('select * from coach_projection.player_coaches_public()')).rejects.toThrow()
    await expect(rows('select sync_player_season_match(null)')).rejects.toThrow()
    await expect(rows('select * from latest_player_entries(null,null,now())')).rejects.toThrow()
    await expect(rows("select record_feed_impressions('{}','{}')")).rejects.toThrow(/permission denied/)
    await expect(rows("select apply_article_scores('[]')")).rejects.toThrow(/permission denied/)
  } finally {
    await db.exec('reset role')
  }
})

it('triggers still maintain season totals on inserts, corrections and deletes', async () => {
  await db.exec(`insert into matches(id,tournament_id,status,winner_pair,pair1_player1_id)
    values ('${id(9)}','${id(2)}','finished',1,'${id(1)}')`)
  const stats = () => rows('select wins,matches from player_season_stats')
  expect(await stats()).toEqual([{ wins: 1, matches: 1 }])
  await db.exec('update matches set winner_pair=2')
  expect(await stats()).toEqual([{ wins: 0, matches: 1 }])
  await db.exec('delete from matches')
  expect(await stats()).toEqual([{ wins: 0, matches: 0 }])
})

it('timestamps instant events, counts a mixed batch once and updates scores idempotently', async () => {
  await db.exec(`
    insert into ops_events default values;
    insert into articles(id,status,published_at) values ('${id(1)}','active',now()), ('${id(
    2
  )}','hidden',now());
    insert into highlights(id,status,published_at) values ('${id(3)}','active',now());
    select record_feed_impressions(array['${id(1)}','${id(1)}','${id(2)}']::uuid[], array['${id(
    3
  )}']::uuid[]);
  `)
  const apply = () => rows(`select apply_article_scores('[{"id":"${id(1)}","quality_score":0.5}]') as n`)
  expect(await apply()).toEqual([{ n: 1 }])
  expect(await apply()).toEqual([{ n: 0 }])
  expect(await rows('select impression_count from articles order by id')).toEqual([
    { impression_count: 1 },
    { impression_count: 0 },
  ])
  expect(await rows('select impression_count from highlights')).toEqual([{ impression_count: 1 }])
})
