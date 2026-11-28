-- Additive, deliberately NOT applied by the implementation task.
-- A separate login, with no password until an operator configures one, is required.
BEGIN;
CREATE ROLE sports_mcp_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
CREATE ROLE sports_mcp_login LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT sports_mcp_reader TO sports_mcp_login;
ALTER ROLE sports_mcp_login SET default_transaction_read_only = on;
ALTER ROLE sports_mcp_login SET statement_timeout = '6s';
ALTER ROLE sports_mcp_login SET idle_in_transaction_session_timeout = '10s';
CREATE SCHEMA sports_mcp;
REVOKE ALL ON SCHEMA sports_mcp FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA sports_mcp TO sports_mcp_reader;

-- Freeze columns at migration time: later columns/tables are NOT automatically
-- exposed. Only sports relations are included; identity/credential, commerce,
-- user activity, raw ingestion, staff notes and operational tables stay private.
DO $$
DECLARE relation_name text; projection text;
BEGIN
 FOREACH relation_name IN ARRAY ARRAY[
  'players','tournaments','matches','sets','games','match_points','match_stats',
  'seasons','player_ranking_snapshots','player_season_stats','player_tournament_earnings',
  'tournament_entries','tournament_draws','tournament_projection_snapshots',
  'coaches','coach_aliases','player_coaches','player_birthplaces','birthplace_municipalities',
  'padel_brands','padel_rackets','player_equipment',
  'match_live_odds','match_live_odds_snapshots',
  'world_cup_archive_editions','world_cup_archive_sources','world_cup_archive_records',
  'teams','team_seasons','team_memberships','team_fixtures','team_fixture_slots',
  'team_fixture_slot_players','league_ties','league_standings',
  'operator_scouting_sessions','operator_video_scouting_sessions',
  'operator_manual_scouting_matches','operator_manual_video_scouting_sessions'
 ] LOOP
  IF to_regclass('public.' || relation_name) IS NULL THEN
   RAISE EXCEPTION 'Required sports table missing: %', relation_name;
  END IF;
  SELECT string_agg(CASE WHEN a.attname='document' THEN
    '(document #- ''{setup,videoSourceUrl}'') AS document'
    ELSE quote_ident(a.attname) END, ', ' ORDER BY a.attnum) INTO projection
  FROM pg_attribute a WHERE a.attrelid=to_regclass('public.' || relation_name)
   AND a.attnum>0 AND NOT a.attisdropped
   AND a.attname !~ '(email|password|token|secret|phone|user_id|created_by|updated_by|reviewed_by|assigned_to)'
   AND a.attname NOT IN ('notes','raw_payload','raw_html','request_hash','write_id');
  EXECUTE format('CREATE VIEW sports_mcp.%I WITH (security_barrier=true) AS SELECT %s FROM public.%I', relation_name, projection, relation_name);
 END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA sports_mcp FROM PUBLIC,anon,authenticated,sports_mcp_login;
GRANT SELECT ON ALL TABLES IN SCHEMA sports_mcp TO sports_mcp_reader;

CREATE TABLE public.sports_mcp_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE CHECK (email=lower(trim(email))),
 token_hash text NOT NULL UNIQUE,
 token_prefix text NOT NULL,
 created_by uuid REFERENCES public.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '90 days'),
 revoked_at timestamptz,
 last_used_at timestamptz,
 window_started_at timestamptz NOT NULL DEFAULT now(),
 window_requests integer NOT NULL DEFAULT 0
);
CREATE TABLE public.sports_mcp_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grant_id uuid NOT NULL REFERENCES public.sports_mcp_grants(id),
 actor_user_id uuid REFERENCES public.users(id),
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sports_mcp_audit_grant_time ON public.sports_mcp_audit(grant_id,created_at DESC);
ALTER TABLE public.sports_mcp_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_mcp_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_mcp_grants, public.sports_mcp_audit FROM PUBLIC,anon,authenticated,sports_mcp_reader,sports_mcp_login;
GRANT SELECT,INSERT,UPDATE ON public.sports_mcp_grants TO service_role;
GRANT SELECT,INSERT ON public.sports_mcp_audit TO service_role;
GRANT USAGE ON SEQUENCE public.sports_mcp_audit_id_seq TO service_role;
COMMIT;
