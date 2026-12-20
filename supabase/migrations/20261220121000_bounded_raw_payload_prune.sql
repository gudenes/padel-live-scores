-- Install before the new worker. Installation does not run cleanup.
begin;
set local lock_timeout = '2s';
create or replace function public.prune_expired_raw_payloads(
  p_cutoff timestamptz, p_limit integer
) returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare
  removed integer;
  cutoff timestamptz;
begin
  if p_limit is null or p_limit not between 1 and 500
     or p_cutoff is null or not isfinite(p_cutoff) then
    raise exception 'Invalid retention bounds' using errcode = '22023';
  end if;
  -- The caller can retain longer, but never shorten the 14-day safety floor.
  cutoff := least(p_cutoff, statement_timestamp() - interval '336 hours');
  if not pg_try_advisory_xact_lock(731028, 1) then
    raise exception 'Retention batch already running' using errcode = '55P03';
  end if;

  -- Each RPC is one short transaction. NOWAIT prevents a locked oldest row
  -- from masquerading as an empty backlog. Never delete parent scrape jobs.
  with batch as materialized (
    select id from padelgod.raw_payloads
    where captured_at < cutoff
    order by captured_at, id
    limit p_limit
    for update nowait
  )
  delete from padelgod.raw_payloads r using batch
    where r.id = batch.id and r.captured_at < cutoff;
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.prune_expired_raw_payloads(timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.prune_expired_raw_payloads(timestamptz, integer)
  to service_role;
notify pgrst, 'reload schema';
commit;
