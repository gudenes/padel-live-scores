import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'

const db = new PGlite()
const migration = (name: string) => readFileSync('supabase/migrations/20261220' + name + '.sql', 'utf8')
const rows = async (q: string) => (await db.query(q)).rows
const tables = ['games', 'sets', 'matches', 'tournaments', 'players', 'match_stats', 'match_stats_unresolved']
const indexes = migration('170200_redundant_match_indexes')
const rls = migration('170100_match_grants_and_policy_lookups')

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns text language sql stable as $$ select current_setting('test.uid',true) $$;
    create function auth.role() returns text language sql stable as $$ select current_user::text $$;
    create schema padelgod;
    create table padelgod.results_snapshots(id serial primary key, tournament_id text, category text, day_number text, round_label text, court text, match_widget_id text, team1_player1_name text, team1_player2_name text, team2_player1_name text, team2_player2_name text, set_scores text, winner_team text, status text, captured_at timestamptz);
    create table padelgod.oop_snapshots(id serial primary key, tournament_id text, category text, day_number text, round_label text, court text, court_position text, scheduled_label text, team1_player1_name text, team1_player2_name text, team2_player1_name text, team2_player2_name text, match_widget_id text, status text, captured_at timestamptz);
    create table padelgod.entry_list_snapshots(id serial primary key, tournament_id text, category text, fip_id text, name text, country text, captured_at timestamptz, seed text, partner_fip_id text, partner_name text, draw_type text);
    grant usage on schema padelgod to service_role;
    grant select on all tables in schema padelgod to service_role;
    create table feed_clients(owner_id text, environment text);
    grant select,insert,update on feed_clients to authenticated;
    alter table feed_clients enable row level security;
    create policy feed_clients_owner_insert on feed_clients for insert to authenticated
      with check (owner_id=auth.uid() and environment='test');
    create policy feed_clients_owner_select on feed_clients for select to authenticated using (owner_id=auth.uid());
    create policy feed_clients_owner_revoke on feed_clients for update to authenticated
      using (owner_id=auth.uid()) with check (owner_id=auth.uid());
    insert into feed_clients values ('a','test'),('b','test');
    create schema vision_control;
    create table vision_control.team_players(team_id text);
    grant usage on schema vision_control to authenticated;
    grant select on vision_control.team_players to authenticated;
    insert into vision_control.team_players values ('a'), ('b');
    alter table vision_control.team_players enable row level security;
    create policy players_read on vision_control.team_players for select using (
      current_setting('hub.admin',true)='true' or team_id=current_setting('hub.team',true));
  `)
  for (const t of tables) {
    await db.exec(`
      create table ${t}(id int, match_id int, set_id int, court_order int, external_id text,
        status text, tournament_id int, source_suppressed boolean);
      insert into ${t}(id,source_suppressed) values(1,false),(2,true);
      grant all on ${t} to anon,authenticated,service_role;
      alter table ${t} enable row level security;
      create policy "${t.startsWith('match_stats') ? 'Service role full access to ' : 'Service write '}${t}"
        on ${t} for all using (true) with check (true);
      ${t === 'match_stats_unresolved' ? '' : 'create policy read_all on ' + t + ' for select using (true);'}
    `)
  }
  await db.exec(`
    create policy visibility on tournaments as restrictive for select to anon,authenticated using (not source_suppressed);
    create index games_match_id_idx on games(match_id); create index idx_games_match_id on games(match_id);
    create index games_set_id_idx on games(set_id); create index idx_games_set_id on games(set_id);
    create index matches_court_order_idx1 on matches(court_order); create index matches_court_order_idx on matches(court_order);
    create index matches_external_id_idx on matches(external_id); create index idx_matches_external_id on matches(external_id);
    create index matches_status_idx on matches(status); create index idx_matches_status on matches(status);
    create index matches_tournament_id_idx on matches(tournament_id); create index idx_matches_tournament_id on matches(tournament_id);
    create index sets_match_id_idx on sets(match_id); create index idx_sets_match_id on sets(match_id);
  `)
  await db.exec(migration('170000_worker_snapshot_reads'))
  await db.exec(rls)
}, 30000)

afterAll(async () => { await db.close() })

it('keeps the complete latest entry set across tournaments, categories and row limits', async () => {
  await db.exec(`
    insert into padelgod.entry_list_snapshots(tournament_id,category,fip_id,captured_at)
      select 't','men',g::text,'2026-01-03' from generate_series(1,10001) g;
    insert into padelgod.entry_list_snapshots(tournament_id,category,fip_id,captured_at) values
      ('t','men','old','2026-01-02'), ('t','women','w','2026-01-02'),
      ('other','men','m','2026-01-02'), ('older','men','excluded','2026-01-01');
    set role service_role;
  `)
  expect(await rows(`select (v->>'count')::int n, json_array_length(v->'rows') len,
    v->'rows'->0->>'fip_id' first from worker_latest_entry_list('2026-01-02') v`))
    .toEqual([{n: 10003, len: 10003, first: 'w'}])
  expect(await rows("select worker_latest_entry_list('2027-01-01') v"))
    .toEqual([{ v: { count: 0, rows: [] } }])
  await db.exec('reset role')
})

it('isolates widget IDs by tournament, ignores nulls and breaks ties by ID', async () => {
  for (const stream of ['results', 'oop']) {
    await db.exec(`insert into padelgod.${stream}_snapshots(tournament_id,match_widget_id,captured_at)
      values ('a','1','2026-01-01'),('a','1','2026-01-02'),('a','1','2026-01-02'),
      ('b','1','2026-01-02'),('b',null,'2026-01-02'),('c','3','2025-12-01')`)
    expect(await rows(`select j->>'id' id from json_array_elements(
      worker_latest_${stream}('2026-01-01')->'rows') j`)).toEqual([{id:'2'}, {id:'4'}])
  }
})

it('preserves public visibility, denies writes and keeps server access', async () => {
  for (const role of ['anon','authenticated']) {
    await db.exec('set role ' + role)
    expect(await rows('select id from tournaments')).toEqual([{id:1}])
    expect(await rows('select id from match_stats_unresolved')).toEqual([])
    for (const t of tables) {
      await expect(db.exec('delete from ' + t + ' where false')).rejects.toThrow(/permission denied/)
    }
    for (const stream of ['entry_list','results','oop']) {
      await expect(db.exec(`select worker_latest_${stream}(now())`)).rejects.toThrow(/permission denied/)
    }
    await db.exec('reset role')
  }
  await db.exec('set role service_role')
  for (const t of tables) {
    expect(await rows('update ' + t + ' set id=id returning id')).toHaveLength(2)
  }
  await db.exec('reset role')
})

it('preserves user, team, admin, and environment filters on repeat application', async () => {
  await db.exec(rls)
  await db.exec("set role authenticated; set test.uid='a'; set hub.team='b'; set hub.admin='false'")
  expect(await rows('select owner_id from feed_clients')).toEqual([{owner_id:'a'}])
  await expect(db.exec("insert into feed_clients values ('a','prod')")).rejects.toThrow(/row-level security/)
  await expect(db.exec("update feed_clients set owner_id='b'")).rejects.toThrow(/row-level security/)
  await db.exec("insert into feed_clients values ('a','test')")
  expect(await rows('select * from vision_control.team_players')).toEqual([{team_id:'b'}])
  await db.exec("set hub.admin='true'")
  expect(await rows('select * from vision_control.team_players')).toHaveLength(2)
  await db.exec('reset role')
})

it('aborts on a changed index, otherwise retains all seven equivalent definitions', async () => {
  await db.exec('drop index idx_sets_match_id; create index idx_sets_match_id on sets(id)')
  await expect(db.exec(indexes)).rejects.toThrow(/Cannot verify duplicate/)
  await db.exec('rollback')
  const count = () => rows("select count(*)::int n from pg_indexes where schemaname='public'")
  expect(await count()).toEqual([{n:14}])
  await db.exec('drop index idx_sets_match_id; create index idx_sets_match_id on sets(match_id)')
  await db.exec(indexes)
  await db.exec(indexes)
  expect(await count()).toEqual([{n:7}])
})

it('keeps every former web and admin cron on exactly one Railway schedule, with no Vercel triggers', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'))
  expect(vercel.crons ?? []).toEqual([])
  expect(JSON.parse(readFileSync('apps/ops/vercel.json', 'utf8')).crons ?? []).toEqual([])
  const runner = readFileSync('scripts/railway-cron-runner.mjs', 'utf8')
  const jobs = [...runner.matchAll(/path: '([^']+)', cron: '([^']+)'/g)]
  expect(new Set(jobs.map(j => j[1])).size).toBe(jobs.length)
  const admin = [...runner.matchAll(/path: '([^']+)', cron: '([^']+)', target: 'admin'/g)]
  expect(Object.fromEntries(admin.map(j => [j[1], j[2]]))).toEqual({
    '/api/internal/seo-snapshot': '0 9 * * *',
    '/api/internal/sitemap-crawl': '15 9 * * *',
    '/api/internal/seo-digest': '30 9 * * *',
    '/api/internal/growth-snapshot': '45 9 * * *',
  })
  const web = Object.fromEntries(jobs.filter(j => j[1].startsWith('/api/cron/')).map(j => [j[1], j[2]]))
  expect(web).toEqual({
    '/api/cron/play-result-push': '* * * * *',
    '/api/cron/process-factsheets': '8 */2 * * *',
    '/api/cron/sync-highlights': '20 */1 * * *',
    '/api/cron/youtube-channels-discover': '*/2 * * * *',
    '/api/cron/sync-articles': '40 */1 * * *',
    '/api/cron/enrich-articles': '*/15 * * * *',
    '/api/cron/regenerate-dynamic-sources': '0 5 * * 1',
    '/api/cron/sync-articles-dynamic': '0 3 * * 3',
    '/api/cron/refresh-source-volume': '0 4 * * *',
    '/api/cron/quality-scores': '7 * * * *',
    '/api/cron/nacho-health': '0 7 * * *',
    '/api/cron/sync-broadcasters': '0 4 * * 0',
    '/api/cron/oop-monitor': '30 */2 * * *',
    '/api/cron/editorial-gen': '0 6 * * *',
    '/api/cron/anon-push-cleanup': '0 4 * * 1',
    '/api/cron/resolve-predictions': '*/5 * * * *',
    '/api/cron/recompute-earnings': '0 6 * * 1',
    '/api/cron/reconcile-match-category': '25 * * * *',
  })
})
