-- Compute the working set once in one statement per stream. Returning a scalar
-- envelope avoids PostgREST row caps. Entries retain every row at the latest
-- timestamp. Widget ties use a stable ID. No persisted copies or refresh jobs.
begin;
set local lock_timeout = '1s';

create or replace function public.worker_latest_results(p_since timestamptz)
returns json language sql stable security invoker set search_path = '' as $$
  with latest as materialized (
    select tournament_id, match_widget_id, max(captured_at) as captured_at
    from padelgod.results_snapshots
    where captured_at >= p_since and match_widget_id is not null
    group by tournament_id, match_widget_id
  ), selected as (
    select s.id, s.tournament_id, s.category, s.day_number, s.round_label, s.court,
           s.match_widget_id, s.team1_player1_name, s.team1_player2_name, s.team2_player1_name,
           s.team2_player2_name, s.set_scores, s.winner_team, s.status, s.captured_at
    from latest l
    cross join lateral (
      select r.* from padelgod.results_snapshots r
      where r.tournament_id = l.tournament_id and r.match_widget_id = l.match_widget_id
        and r.captured_at = l.captured_at
      order by r.id limit 1
    ) s
    order by s.captured_at, s.id
  )
  select json_build_object('count', count(*), 'rows', coalesce(json_agg(selected), '[]'::json))
  from selected;
$$;
revoke all on function public.worker_latest_results(timestamptz) from public, anon, authenticated;
grant execute on function public.worker_latest_results(timestamptz) to service_role;

create or replace function public.worker_latest_oop(p_since timestamptz)
returns json language sql stable security invoker set search_path = '' as $$
  with latest as materialized (
    select tournament_id, match_widget_id, max(captured_at) as captured_at
    from padelgod.oop_snapshots
    where captured_at >= p_since and match_widget_id is not null
    group by tournament_id, match_widget_id
  ), selected as (
    select s.id, s.tournament_id, s.category, s.day_number, s.round_label, s.court,
           s.court_position, s.scheduled_label, s.team1_player1_name, s.team1_player2_name,
           s.team2_player1_name, s.team2_player2_name, s.match_widget_id, s.status,
           s.captured_at
    from latest l
    cross join lateral (
      select r.* from padelgod.oop_snapshots r
      where r.tournament_id = l.tournament_id and r.match_widget_id = l.match_widget_id
        and r.captured_at = l.captured_at
      order by r.id limit 1
    ) s
    order by s.captured_at, s.id
  )
  select json_build_object('count', count(*), 'rows', coalesce(json_agg(selected), '[]'::json))
  from selected;
$$;
revoke all on function public.worker_latest_oop(timestamptz) from public, anon, authenticated;
grant execute on function public.worker_latest_oop(timestamptz) to service_role;

create or replace function public.worker_latest_entry_list(p_since timestamptz)
returns json language sql stable security invoker set search_path = '' as $$
  with latest as materialized (
    select tournament_id, category, max(captured_at) as captured_at, min(captured_at) as first_seen
    from padelgod.entry_list_snapshots
    where captured_at >= p_since
    group by tournament_id, category
  ), selected as (
    select s.tournament_id, s.category, s.fip_id, s.name, s.country, s.captured_at, s.seed,
           s.partner_fip_id, s.partner_name, s.draw_type
    from latest l
    cross join lateral (
      select r.* from padelgod.entry_list_snapshots r
      where r.tournament_id = l.tournament_id and r.category = l.category
        and r.captured_at = l.captured_at
      offset 0
    ) s
    order by l.first_seen, s.captured_at, s.id
  )
  select json_build_object('count', count(*), 'rows', coalesce(json_agg(selected), '[]'::json))
  from selected;
$$;
revoke all on function public.worker_latest_entry_list(timestamptz) from public, anon, authenticated;
grant execute on function public.worker_latest_entry_list(timestamptz) to service_role;

notify pgrst, 'reload schema';
commit;
