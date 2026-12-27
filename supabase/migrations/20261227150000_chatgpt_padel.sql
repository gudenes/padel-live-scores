-- Independent grant, code and token store. Existing analyst deployments cannot
-- recognize a pilot token, even during rolling deployment or rollback.
BEGIN;
CREATE ROLE padel_chatgpt_login LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
ALTER ROLE padel_chatgpt_login SET default_transaction_read_only = on;
ALTER ROLE padel_chatgpt_login SET statement_timeout = '6s';
CREATE SCHEMA padel_chatgpt;
REVOKE ALL ON SCHEMA padel_chatgpt FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA padel_chatgpt TO padel_chatgpt_login;
CREATE VIEW padel_chatgpt.starts WITH (security_barrier=true) AS
 SELECT season, through_date, profile_id, player, category, country, tournament,
        starts_on, tour, tier, edition_id
 FROM sports_mcp.player_tournament_starts
 WHERE tour IN ('Premier Padel','FIP Tour');
REVOKE ALL ON padel_chatgpt.starts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON padel_chatgpt.starts TO padel_chatgpt_login;

CREATE TABLE public.chatgpt_mcp_grants (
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
CREATE TABLE public.chatgpt_mcp_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grant_id uuid NOT NULL REFERENCES public.chatgpt_mcp_grants(id),
 actor_user_id uuid REFERENCES public.users(id),
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chatgpt_mcp_audit_grant_time ON public.chatgpt_mcp_audit(grant_id,created_at DESC);
ALTER TABLE public.chatgpt_mcp_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatgpt_mcp_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chatgpt_mcp_grants, public.chatgpt_mcp_audit FROM PUBLIC,anon,authenticated,sports_mcp_reader,sports_mcp_login,padel_chatgpt_login;
GRANT SELECT,INSERT,UPDATE ON public.chatgpt_mcp_grants TO service_role;
GRANT SELECT,INSERT ON public.chatgpt_mcp_audit TO service_role;
GRANT USAGE ON SEQUENCE public.chatgpt_mcp_audit_id_seq TO service_role;

ALTER TABLE public.chatgpt_mcp_grants ADD COLUMN user_id uuid REFERENCES public.users(id);
CREATE TABLE public.chatgpt_mcp_oauth_clients (
 id text PRIMARY KEY,
 name text NOT NULL,
 redirect_uris text[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.chatgpt_mcp_oauth_codes (
 code_hash text PRIMARY KEY,
 client_id text NOT NULL REFERENCES public.chatgpt_mcp_oauth_clients(id),
 grant_id uuid NOT NULL REFERENCES public.chatgpt_mcp_grants(id),
 grant_token_hash text NOT NULL,
 redirect_uri text NOT NULL,
 challenge text NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE TABLE public.chatgpt_mcp_oauth_tokens (
 access_hash text PRIMARY KEY,
 refresh_hash text NOT NULL UNIQUE,
 client_id text NOT NULL REFERENCES public.chatgpt_mcp_oauth_clients(id),
 grant_id uuid NOT NULL REFERENCES public.chatgpt_mcp_grants(id),
 grant_token_hash text NOT NULL,
 access_expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour',
 refresh_expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
CREATE INDEX chatgpt_mcp_oauth_tokens_grant ON public.chatgpt_mcp_oauth_tokens(grant_id);
ALTER TABLE public.chatgpt_mcp_oauth_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatgpt_mcp_oauth_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatgpt_mcp_oauth_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chatgpt_mcp_oauth_clients,public.chatgpt_mcp_oauth_codes,public.chatgpt_mcp_oauth_tokens FROM PUBLIC,anon,authenticated,sports_mcp_reader,sports_mcp_login,padel_chatgpt_login;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.chatgpt_mcp_oauth_clients,public.chatgpt_mcp_oauth_codes,public.chatgpt_mcp_oauth_tokens TO service_role;
COMMIT;
