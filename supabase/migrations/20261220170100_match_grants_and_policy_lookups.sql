-- Match data is read-only for browser clients. Keep the existing SELECT
-- policies, including the restrictive tournament visibility filter.
begin;
set local lock_timeout = '1s';

do $policy$
declare
  t text;
  p record;
  expr text;
  rewritten text;
  clause text;
  setting text;
begin
  if not exists (select from pg_roles where rolname='service_role' and rolbypassrls) then
    raise exception 'Expected a server role that bypasses RLS';
  end if;
  foreach t in array array['games','sets','matches','tournaments','players','match_stats','match_stats_unresolved'] loop
    if not exists (select from pg_class where oid=to_regclass('public.' || t) and relrowsecurity)
      or not has_table_privilege('service_role', 'public.' || t, 'INSERT')
      or not has_table_privilege('service_role', 'public.' || t, 'UPDATE')
      or not has_table_privilege('service_role', 'public.' || t, 'DELETE') then
      raise exception 'Unexpected permissions on %', t;
    end if;
    if t <> 'match_stats_unresolved' and not exists (
      select from pg_policies where schemaname='public' and tablename=t
        and cmd='SELECT' and permissive='PERMISSIVE' and qual='true' and 'public'=any(roles)
    ) then raise exception 'Missing public read on %', t; end if;
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from public, anon, authenticated', t);
    if t = 'match_stats_unresolved' then
      alter policy "Service role full access to match_stats_unresolved"
        on public.match_stats_unresolved to service_role
        using ((select auth.role()) = 'service_role') with check ((select auth.role()) = 'service_role');
    else
      execute format('drop policy if exists %I on public.%I',
        case when t='match_stats' then 'Service role full access to match_stats'
             else 'Service write ' || t end, t);
    end if;
  end loop;

  -- Only wrap row-independent lookups. Preserve all joins, predicates,
  -- commands, policy roles, and the distinction between USING and WITH CHECK.
  for p in select * from pg_policies where ((schemaname='public' and (tablename,policyname) in (values
      ('push_subscriptions','Users can delete own subscriptions'),
      ('push_subscriptions','Users can insert own subscriptions'),
      ('push_subscriptions','Users can read own subscriptions'),
      ('feed_clients','feed_clients_owner_insert'),
      ('feed_clients','feed_clients_owner_revoke'),
      ('feed_clients','feed_clients_owner_select'),
      ('market_trades','trades_own_read'),
      ('market_positions','positions_own_read'),
      ('guaca_ledger','ledger_own_read'),
      ('user_guaca_balance','balance_own_read'),
      ('market_payouts','payouts_own'),
      ('play_result_notices','result_notices_own')))
    or (schemaname in ('vision_control','vision_control_test') and (
        (tablename='team_players' and policyname in ('players_read','players_insert','players_update'))
        or (tablename='team_scouting_grants' and policyname in ('scouting_read','scouting_insert','scouting_update')))))
  loop
    clause := '';
    for i in 1..2 loop
      expr := case when i=1 then p.qual else p.with_check end;
      if expr is null then continue; end if;
      rewritten := expr;
      foreach setting in array array['auth.uid()', 'current_setting(''hub.admin''::text, true)',
        'current_setting(''hub.team''::text, true)', 'current_setting(''hub.actor''::text, true)'] loop
        if strpos(expr, 'SELECT ' || setting) = 0 then
          rewritten := replace(rewritten, setting, '(SELECT ' || setting || ')');
        end if;
      end loop;
      if rewritten <> expr then
        clause := clause || case when i=1 then ' using (' else ' with check (' end || rewritten || ')';
      end if;
    end loop;
    if clause <> '' then
      execute format('alter policy %I on %I.%I%s', p.policyname, p.schemaname, p.tablename, clause);
    end if;
  end loop;
end $policy$;

commit;
