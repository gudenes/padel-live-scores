BEGIN;
ALTER TABLE public.sports_mcp_grants ADD COLUMN user_id uuid REFERENCES public.users(id);
CREATE TABLE public.sports_mcp_oauth_clients (
 id text PRIMARY KEY,
 name text NOT NULL,
 redirect_uris text[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sports_mcp_oauth_codes (
 code_hash text PRIMARY KEY,
 client_id text NOT NULL REFERENCES public.sports_mcp_oauth_clients(id),
 grant_id uuid NOT NULL REFERENCES public.sports_mcp_grants(id),
 grant_token_hash text NOT NULL,
 redirect_uri text NOT NULL,
 challenge text NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE TABLE public.sports_mcp_oauth_tokens (
 access_hash text PRIMARY KEY,
 refresh_hash text NOT NULL UNIQUE,
 client_id text NOT NULL REFERENCES public.sports_mcp_oauth_clients(id),
 grant_id uuid NOT NULL REFERENCES public.sports_mcp_grants(id),
 grant_token_hash text NOT NULL,
 access_expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour',
 refresh_expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
CREATE INDEX sports_mcp_oauth_tokens_grant ON public.sports_mcp_oauth_tokens(grant_id);
ALTER TABLE public.sports_mcp_oauth_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_mcp_oauth_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_mcp_oauth_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sports_mcp_oauth_clients,public.sports_mcp_oauth_codes,public.sports_mcp_oauth_tokens FROM PUBLIC,anon,authenticated,sports_mcp_reader,sports_mcp_login;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.sports_mcp_oauth_clients,public.sports_mcp_oauth_codes,public.sports_mcp_oauth_tokens TO service_role;
COMMIT;
