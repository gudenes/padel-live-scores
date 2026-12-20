-- Get only this player's rows from the latest nonempty scrape of each draw category.
-- Pick the job before the player, so withdrawals never resurrect older entries.
-- The lateral scans use the existing tournament/category/time and scrape-job indexes.
begin;
set local lock_timeout = '2s';
create or replace function public.latest_player_entries(
  p_fip_id text, p_normalized_name text, p_now timestamptz
) returns table (
  scrape_job_id uuid, tournament_id uuid, category text, draw_type text,
  fip_id text, name text, seed integer, partner_name text, captured_at timestamptz
) language sql stable security invoker set search_path = '' as $$
  with latest as materialized (
    select t.id as tournament_id, c.category, job.scrape_job_id
    from public.tournaments t
    cross join (values ('men'), ('women')) as c(category)
    cross join lateral (
      select e.scrape_job_id
      from padelgod.entry_list_snapshots e
      where e.tournament_id = t.id and e.category = c.category
      order by e.captured_at desc, e.scrape_job_id desc
      limit 1
    ) job
    where t.ends_at > p_now
  )
  select e.scrape_job_id, e.tournament_id, e.category, e.draw_type, e.fip_id,
         e.name, e.seed, e.partner_name, e.captured_at
  from latest l
  cross join lateral (
    select s.*
    from padelgod.entry_list_snapshots s
    where s.scrape_job_id = l.scrape_job_id
      and s.tournament_id = l.tournament_id and s.category = l.category
      and case when nullif(p_fip_id,'') is not null then
        regexp_replace(s.fip_id, '^fip-', '') = regexp_replace(p_fip_id, '^fip-', '')
      else s.fip_id is null and p_normalized_name is not null and
        trim(regexp_replace(regexp_replace(normalize(lower(s.name), NFD),
          U&'[\0300-\036f]', '', 'g'), '[^a-z0-9]+', ' ', 'g')) = p_normalized_name
      end
    offset 0
  ) e
  order by e.captured_at desc, e.id;
$$;
revoke all on function public.latest_player_entries(text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.latest_player_entries(text,text,timestamptz) to service_role;
notify pgrst, 'reload schema';
commit;
