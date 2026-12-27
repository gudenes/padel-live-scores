import type { Pool } from 'pg'
import type { CatalogFilters } from '@/lib/scouting/match-catalog'

export interface PlayerOption {
  id: string
  name: string
  avatar_url: string | null
  country: string | null
  category: string | null
}
export interface EventOption {
  id: string
  name: string
  country: string | null
  year: string
}

const playerFields =
  "p.id, coalesce(nullif(p.display_name,''),p.name) as name, p.avatar_url, p.country, p.category"
const eventFields = "t.id, t.name, t.country, to_char(t.starts_at,'YYYY') as year"

export async function matchOptions(db: Pool, filters: CatalogFilters) {
  const ids = [filters.tournament, ...filters.events.split(',')].filter(Boolean)
  // Keep shortcuts stable when changing player or paginating. Only inspect recent roster IDs.
  const [players, events] = await Promise.all([
    db.query<PlayerOption>(
      `with recent as (
  select scheduled_at, array[pair1_player1_id,pair1_player2_id,pair2_player1_id,pair2_player2_id] ids
  from public.matches where scheduled_at<=now() order by scheduled_at desc limit 48
 ), appearances as (
  select id,max(scheduled_at) as last_seen from recent cross join lateral unnest(ids) as id group by id
 )
 select ${playerFields} from (select id,last_seen from appearances where id is not null
 union all select $1::uuid,null where $1::uuid is not null and not exists(select 1 from appearances where id=$1::uuid)) a
 join public.players p on p.id=a.id
 order by a.last_seen desc nulls last,p.ranking asc nulls last,p.id`,
      [filters.player || null],
    ),
    db.query<EventOption>(
      `select ${eventFields} from public.tournaments t
 where t.id=any($1::uuid[]) or (t.starts_at<=current_date and exists(select 1 from public.matches m where m.tournament_id=t.id))
 order by (t.id=any($1::uuid[])) desc, case when t.level in ('major','p1','p2','finals') then 0 else 1 end,t.starts_at desc nulls last,t.id limit 28`,
      [ids],
    ),
  ])
  return { players: players.rows, events: events.rows }
}

export async function searchOptions(db: Pool, kind: 'player' | 'tournament', text: string) {
  const term = text.trim().slice(0, 80)
  if (term.length < 2) return []
  if (kind === 'player')
    return (
      await db.query<PlayerOption>(
        `select ${playerFields} from public.players p
 where strpos(lower(concat_ws(' ',p.name,p.display_name)),lower($1))>0 order by p.ranking asc nulls last,p.name,p.id limit 20`,
        [term],
      )
    ).rows
  return (
    await db.query<EventOption>(
      `select ${eventFields} from public.tournaments t
 where strpos(lower(concat_ws(' ',t.name,t.location,to_char(t.starts_at,'YYYY'))),lower($1))>0
 and exists(select 1 from public.matches m where m.tournament_id=t.id)
 order by t.starts_at desc nulls last,t.id limit 20`,
      [term],
    )
  ).rows
}
