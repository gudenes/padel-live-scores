-- Keep the public view names, grants and columns. The API roles never receive
-- access to private coach rows. Private readers accept no input, use a fixed
-- search path and project only the fields of the original public views.
begin;
set local lock_timeout = '2s';
revoke execute on function public.sync_player_season_match(uuid),
  public.player_season_match_changed(), public.player_season_tournament_changed()
  from public, anon, authenticated;
grant execute on function public.sync_player_season_match(uuid) to service_role;

create schema if not exists coach_projection;
revoke all on schema coach_projection from public, anon, authenticated;

create or replace function coach_projection.coach_rankings_public()
returns table (coach_id uuid, display_name text, slug text, player_count integer, men_points bigint,
  women_points bigint, total_points bigint, rank_overall bigint, rank_men bigint,
  rank_women bigint, country text, avatar_url text)
language sql stable security definer set search_path = '' as $$
with agg as (
  select
    c.id as coach_id, c.display_name, c.slug, c.country, c.avatar_url,
    count(p.id)::int as player_count,
    coalesce(sum(p.points) filter (where p.category = 'men'), 0)::bigint as men_points,
    coalesce(sum(p.points) filter (where p.category = 'women'), 0)::bigint as women_points,
    coalesce(sum(p.points), 0)::bigint as total_points
  from public.coaches c
  join public.player_coaches pc on pc.coach_id = c.id
  join public.players p on p.id = pc.player_id and coalesce(p.tier, 'pro') = 'pro'
  where c.status in ('unreviewed', 'verified')
  group by c.id
)
select
  a.coach_id, a.display_name, a.slug, a.player_count,
  a.men_points, a.women_points, a.total_points,
  rank() over (order by a.total_points desc) as rank_overall,
  case when a.men_points > 0
    then rank() over (partition by (a.men_points > 0) order by a.men_points desc) end as rank_men,
  case when a.women_points > 0
    then rank() over (partition by (a.women_points > 0) order by a.women_points desc) end as rank_women,
  a.country, a.avatar_url
from agg a
where a.player_count > 0;
$$;
revoke all on function coach_projection.coach_rankings_public() from public, anon, authenticated;
grant execute on function coach_projection.coach_rankings_public() to anon, authenticated, service_role;
create or replace view public.coach_rankings_public
  with (security_invoker = true, security_barrier = true) as
select * from coach_projection.coach_rankings_public();
revoke all on public.coach_rankings_public from public, anon, authenticated;
grant select on public.coach_rankings_public to anon, authenticated, service_role;

create or replace function coach_projection.coach_slug_redirects()
returns table (old_slug text, new_slug text)
language sql stable security definer set search_path = '' as $$
select m.slug as old_slug, t.slug as new_slug
from public.coaches m
join public.coaches t on t.id = m.merged_into
where m.status = 'merged';
$$;
revoke all on function coach_projection.coach_slug_redirects() from public, anon, authenticated;
grant execute on function coach_projection.coach_slug_redirects() to anon, authenticated, service_role;
create or replace view public.coach_slug_redirects
  with (security_invoker = true, security_barrier = true) as
select * from coach_projection.coach_slug_redirects();
revoke all on public.coach_slug_redirects from public, anon, authenticated;
grant select on public.coach_slug_redirects to anon, authenticated, service_role;

create or replace function coach_projection.player_coaches_public()
returns table (player_id uuid, "position" smallint, coach_id uuid, display_name text, slug text, avatar_url text)
language sql stable security definer set search_path = '' as $$
select pc.player_id, pc.position, c.id as coach_id, c.display_name, c.slug, c.avatar_url
from public.player_coaches pc
join public.coaches c on c.id = pc.coach_id
where c.status in ('unreviewed', 'verified');
$$;
revoke all on function coach_projection.player_coaches_public() from public, anon, authenticated;
grant execute on function coach_projection.player_coaches_public() to anon, authenticated, service_role;
create or replace view public.player_coaches_public
  with (security_invoker = true, security_barrier = true) as
select * from coach_projection.player_coaches_public();
revoke all on public.player_coaches_public from public, anon, authenticated;
grant select on public.player_coaches_public to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
