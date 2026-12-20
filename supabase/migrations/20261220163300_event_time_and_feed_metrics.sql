begin;
set local lock_timeout = '2s';
-- Instant events (including the existing source circuit breaker) omit started_at.
-- Timed jobs still pass their own actual start timestamp.
alter table public.ops_events alter column started_at set default statement_timestamp();
revoke execute on function public.auto_disable_dead_sources(double precision) from public, anon, authenticated;
grant execute on function public.auto_disable_dead_sources(double precision) to service_role;

alter table public.articles
  add column if not exists quality_score real default 1.0,
  add column if not exists impression_count integer default 0;
alter table public.highlights add column if not exists impression_count integer default 0;

-- One transaction for a mixed batch. Repeated ids in one flush count once.
create or replace function public.record_feed_impressions(article_ids uuid[], highlight_ids uuid[])
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if cardinality(article_ids) + cardinality(highlight_ids) not between 1 and 50 then
    raise exception 'invalid impression batch';
  end if;
  update public.articles set impression_count = coalesce(impression_count, 0) + 1
    where id = any(article_ids) and status = 'active' and published_at <= now();
  update public.highlights set impression_count = coalesce(impression_count, 0) + 1
    where id = any(highlight_ids) and status = 'active' and published_at <= now();
end;
$$;

-- Update only the score. Never upsert incomplete articles or overwrite counters.
create or replace function public.apply_article_scores(scores jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  update public.articles a set quality_score = s.quality_score
  from jsonb_to_recordset(scores) as s(id uuid, quality_score real)
  where s.id = a.id and a.status = 'active' and s.quality_score is not null
    and a.quality_score is distinct from s.quality_score;
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.record_feed_impressions(uuid[],uuid[]), public.apply_article_scores(jsonb)
  from public, anon, authenticated;
grant execute on function public.record_feed_impressions(uuid[],uuid[]), public.apply_article_scores(jsonb)
  to service_role;
notify pgrst, 'reload schema';
commit;
