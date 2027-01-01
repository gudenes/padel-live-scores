import { PGlite } from '@electric-sql/pglite'
import { expect, it, vi } from 'vitest'
import { intelligenceData } from '../data'
import { cache, invalidateIntelligence } from '../cache'

const query = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
vi.mock('../../office-publication', () => ({ officeMatchIds: async () => [] }))

it('uses the actual start only for finished, unscheduled matches across history and scouting', async () => {
  const db = new PGlite()
  invalidateIntelligence()
  cache.current = undefined
  try {
    await db.exec(`
      set time zone 'UTC';
      create table matches (
        id text, scheduled_at timestamptz, started_at timestamptz, status text, tournament_id text,
        round text, duration int, court text, winner_pair int,
        pair1_player1_id text, pair1_player2_id text, pair2_player1_id text, pair2_player2_id text,
        pair1_player1_name text, pair1_player2_name text, pair2_player1_name text, pair2_player2_name text
      );
      create table tournaments (id text, name text, country text, starts_at date, ends_at date, level text);
      create table sets (match_id text, set_number int, pair1_games int, pair2_games int, set_score text);
      create table operator_video_scouting_sessions (
        match_id text, document jsonb, players jsonb, revision int, updated_at timestamptz, write_id text
      );
      create table operator_scouting_sessions (like operator_video_scouting_sessions);
      create table operator_manual_video_scouting_sessions (like operator_video_scouting_sessions);
      create table operator_manual_scouting_matches (id text, match_date date, tournament_label text, players jsonb);
      insert into matches (id,scheduled_at,started_at,status) values
        ('brussels', null,'2026-04-23 18:07:48+00','finished'),
        ('desk', null,'2026-04-22','finished'),
        ('scheduled','2025-12-31','2026-01-01','finished'),
        ('live',null,'2026-04-22','live'),
        ('unknown',null,null,'finished');
      insert into operator_video_scouting_sessions(match_id) values ('brussels'),('scheduled'),('live'),('unknown');
      insert into operator_scouting_sessions(match_id) values ('desk'),('brussels');
      insert into operator_manual_scouting_matches(id,match_date) values ('private','2024-01-01');
      insert into operator_manual_video_scouting_sessions(match_id) values ('private');
    `)
    query.mockResolvedValueOnce({ rows: [{ version: 'test' }] })
      .mockResolvedValue({ rows: [] })
    await intelligenceData()
    const [, , [sessions, args], [history]] = query.mock.calls
    const dates = async (sql: string, params: unknown[] = []) => {
      const { rows } = await db.query<{ id?: string, match_id?: string, date: string | null }>(sql, params)
      return Object.fromEntries(rows.map(r => [r.match_id ?? r.id, r.date?.slice(0, 10) ?? null]))
    }
    const official = { brussels: '2026-04-23', desk: '2026-04-22', scheduled: '2025-12-31', live: null, unknown: null }
    expect(await dates(history)).toEqual(official)
    expect(await dates(sessions, args)).toEqual({ ...official, private: '2024-01-01' })
  } finally {
    invalidateIntelligence()
    await db.close()
  }
}, 30000)
