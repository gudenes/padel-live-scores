-- Keep one working copy of every index. Abort the entire migration on
-- drift. Use a short lock budget and never cascade to dependent objects.
begin;
set local lock_timeout = '1s';

do $indexes$
declare
  pair record;
begin
  for pair in select * from (values
    ('games_match_id_idx', 'idx_games_match_id'),
    ('games_set_id_idx', 'idx_games_set_id'),
    ('matches_court_order_idx1', 'matches_court_order_idx'),
    ('matches_external_id_idx', 'idx_matches_external_id'),
    ('matches_status_idx', 'idx_matches_status'),
    ('matches_tournament_id_idx', 'idx_matches_tournament_id'),
    ('sets_match_id_idx', 'idx_sets_match_id')
  ) as pairs(retired, retained) loop
    if to_regclass('public.' || pair.retired) is null then continue; end if;
    if not exists (
      select from pg_index a join pg_index b on a.indrelid = b.indrelid
      where a.indexrelid = to_regclass('public.' || pair.retired)
        and b.indexrelid = to_regclass('public.' || pair.retained)
        and a.indisvalid and a.indisready and a.indislive
        and b.indisvalid and b.indisready and b.indislive
        and not (a.indisunique or a.indisprimary or a.indisreplident or a.indisclustered or a.indisexclusion)
        and not exists (select from pg_constraint where conindid=a.indexrelid)
        and substring(pg_get_indexdef(a.indexrelid) from ' USING .*') =
            substring(pg_get_indexdef(b.indexrelid) from ' USING .*')
    ) then raise exception 'Cannot verify duplicate index %', pair.retired; end if;
    execute format('drop index public.%I', pair.retired);
  end loop;
end $indexes$;

commit;
