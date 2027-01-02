import type { Pool } from 'pg'
import { summarize, type Snapshot, type CoveredPlayer } from './briefing'

export async function snapshot(
  db: Pick<Pool, 'query'>,
  groups: Parameters<typeof summarize>[0],
): Promise<Snapshot> {
  const { ids, completedIds, projects } = summarize(groups)
  const summary = { total: ids.length, completed: completedIds.length, projects }
  if (!ids.length) return { ...summary, people: [] }
  // Count identifiable players once per match even when projects overlap.
  const people = await db
    .query<CoveredPlayer>(
      `
 with counts as (
 select slot.id, count(distinct m.id)::int as total,
 count(distinct m.id) filter(where m.id=any($2::uuid[]))::int as completed
 from public.matches m
 cross join lateral unnest(array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]) as slot(id)
 where m.id=any($1::uuid[]) and slot.id is not null group by slot.id
 )
 select p.id,coalesce(nullif(p.display_name,''),p.name) as name,p.avatar_url,p.country,p.ranking,p.category,c.total,c.completed
 from counts c join public.players p on p.id=c.id
 order by c.completed desc,c.total desc,p.name,p.id`,
      [ids, completedIds],
    )
    .then((result) => result.rows)
    .catch(() => null)
  return { ...summary, people }
}
