-- Release the Auth.js-backed readers and writers BEFORE this migration.
-- Limit lock waits so contention rolls back the entire cutover.
begin;
set local lock_timeout = '2s';

revoke all privileges on table public.profiles, public.feature_interest,
  public.user_activity_log, public.user_badges, public.user_bookmarks,
  public.match_ratings, public.articles, public.highlights
  from public, anon, authenticated;

-- Auth.js uses a server session. Direct API roles must not inherit legacy
-- permissive policies if a future migration adds a table grant.
drop policy if exists "Public profile read" on public.profiles;
drop policy if exists "Public badge read" on public.user_badges;
drop policy if exists "Users can earn badges" on public.user_badges;
drop policy if exists "Users can log own activity" on public.user_activity_log;
drop policy if exists "Users can read own activity" on public.user_activity_log;
drop policy if exists "Users can update own bookmarks" on public.user_bookmarks;
drop policy if exists "Users delete own feature_interest" on public.feature_interest;
drop policy if exists "Users insert own feature_interest" on public.feature_interest;
drop policy if exists "Users read own feature_interest" on public.feature_interest;
drop policy if exists "Anyone can read ratings" on public.match_ratings;
drop policy if exists "Auth users can insert own ratings" on public.match_ratings;
drop policy if exists "Auth users can update own ratings" on public.match_ratings;

alter table public.profiles enable row level security;
alter table public.feature_interest enable row level security;
alter table public.user_activity_log enable row level security;
alter table public.user_badges enable row level security;
alter table public.user_bookmarks enable row level security;
alter table public.match_ratings enable row level security;
alter table public.articles enable row level security;
alter table public.highlights enable row level security;

-- Keep source bodies, model diagnostics and unpublished content server-only.
grant select (id, title, source_name, source_icon, source_key, url, image_url,
  snippet, language, published_at, category, tags, click_count, source_weight,
  status, favicon_url, snippet_translations, title_translations, summary_md,
  summary_translations, enrichment_status)
  on public.articles to anon, authenticated;
grant select (id, youtube_id, title, channel_name, thumbnail_url, duration,
  view_count, published_at, tournament_id, category, tags, status,
  allowed_countries, blocked_countries, like_count, comment_count,
  description, channel_quality_score)
  on public.highlights to anon, authenticated;

drop policy if exists published_articles on public.articles;
create policy published_articles on public.articles for select to anon, authenticated
  using (status = 'active' and published_at <= now());
drop policy if exists published_highlights on public.highlights;
create policy published_highlights on public.highlights for select to anon, authenticated
  using (status = 'active' and published_at <= now());

-- Fail closed if inherited grants or unexpected public policies remain.
do $$
declare
  api_role text;
  relation regclass;
begin
  foreach api_role in array array['anon','authenticated'] loop
    foreach relation in array array[
      'public.profiles'::regclass, 'public.feature_interest'::regclass,
      'public.user_activity_log'::regclass, 'public.user_badges'::regclass,
      'public.user_bookmarks'::regclass, 'public.match_ratings'::regclass,
      'public.articles'::regclass, 'public.highlights'::regclass
    ] loop
      if has_table_privilege(api_role, relation, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
         or has_any_column_privilege(api_role, relation, 'INSERT,UPDATE,REFERENCES')
         or (relation not in ('public.articles'::regclass, 'public.highlights'::regclass)
             and has_any_column_privilege(api_role, relation, 'SELECT')) then
        raise exception 'Unexpected privileges for % on %', api_role, relation;
      end if;
      if not (has_table_privilege('service_role', relation, 'SELECT')
              and has_table_privilege('service_role', relation, 'INSERT')
              and has_table_privilege('service_role', relation, 'UPDATE')
              and has_table_privilege('service_role', relation, 'DELETE')) then
        raise exception 'Missing service privileges on %', relation;
      end if;
    end loop;
    if has_column_privilege(api_role, 'public.articles', 'source_body', 'SELECT')
       or has_column_privilege(api_role, 'public.articles', 'enrichment_error', 'SELECT') then
      raise exception 'Unexpected internal article access for %', api_role;
    end if;
  end loop;
  if exists (
    select from pg_policy where polrelid in ('public.articles'::regclass, 'public.highlights'::regclass)
      and polname not in ('published_articles','published_highlights')
      and polcmd in ('*','r') and polpermissive
  ) then
    raise exception 'Review additional editorial policies before enabling feed reads';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
