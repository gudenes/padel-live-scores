-- Small, atomically replaced snapshots. No triggers on the ingestion write path.
create table if not exists padelgod.ingestion_hourly_summaries (
  hour timestamptz primary key,
  refreshed_at timestamptz not null,
  pending boolean not null default false,
  rows jsonb not null default '[]'::jsonb,
  check (jsonb_typeof(rows) = 'array')
);
alter table padelgod.ingestion_hourly_summaries enable row level security;
revoke all on padelgod.ingestion_hourly_summaries from public, anon, authenticated;
grant select on padelgod.ingestion_hourly_summaries to service_role;

create or replace function public.refresh_ingestion_hour(p_hour timestamptz)
returns void language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_hour timestamptz := date_trunc('hour', p_hour at time zone 'UTC') at time zone 'UTC';
  v_as_of timestamptz := statement_timestamp();
  v_rows jsonb;
begin
  if p_hour is null or v_hour < date_trunc('hour', v_as_of) - interval '8 days'
     or v_hour > v_as_of then raise exception 'Hour outside summary retention window'; end if;
  -- Concurrent replicas/backfills must never overwrite a newer snapshot.
  if not pg_try_advisory_xact_lock(739124, (extract(epoch from v_hour)::bigint / 3600)::int) then return; end if;
  select coalesce(jsonb_agg(to_jsonb(grouped)), '[]'::jsonb) into v_rows from (

      select date_trunc('hour', started_at at time zone 'UTC')::text || 'Z' as hour,
        case when target_url like 'https://www.padelfip.com/%' then 'fip' else 'crionet' end as feed,
        job_type as job, status,
        case when status <> 'failed' then null
          when error_message ~* '403|forbidden|cloudflare' then 'Access blocked / HTTP 403'
          when error_message ~* '429|rate.limit' then 'Rate limited / HTTP 429'
          when error_message ~* 'timeout|timed out|abort' then 'Timeout'
          when error_message ~* '502|503|504|500' then 'Upstream server error'
          when error_message ~* 'parse|zero.rows|invalid.json' then 'Parsing / empty data'
          when error_message ~* 'ENOTFOUND|ECONN|network|socket|fetch failed' then 'Network / connection'
          else 'Other / unclassified' end as reason,
        count(*)::int as runs,
        coalesce(sum(duration_ms) filter(where status in ('success','failed')),0)::float as duration_total,
        count(duration_ms) filter(where status in ('success','failed'))::int as duration_count,
        max(started_at)::text as latest
      from padelgod.scrape_jobs
      where started_at >= v_hour and started_at < v_hour + interval '1 hour'
        and started_at <= v_as_of
        and (target_url like 'https://www.padelfip.com/%' or target_url like 'https://widget.matchscorerlive.com/%')
      group by 1,2,3,4,5 order by 1,2,3,4,5
  ) grouped;
  insert into padelgod.ingestion_hourly_summaries (hour, refreshed_at, pending, rows)
  values (v_hour, v_as_of, exists(select 1 from jsonb_array_elements(v_rows) r where r->>'status' in ('running','queued')), v_rows)
  on conflict (hour) do update set refreshed_at=excluded.refreshed_at, pending=excluded.pending, rows=excluded.rows
  where ingestion_hourly_summaries.refreshed_at <= excluded.refreshed_at;
  delete from padelgod.ingestion_hourly_summaries where hour < date_trunc('hour', v_as_of) - interval '8 days';
end;
$$;
revoke all on function public.refresh_ingestion_hour(timestamptz) from public, anon, authenticated;
grant execute on function public.refresh_ingestion_hour(timestamptz) to service_role;
