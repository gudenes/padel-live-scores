import type { Pool } from 'pg'
import type { Person } from '@/lib/scouting/intelligence/model'

export type Directory = {
  total: number
  countries: number
  men: number
  women: number
  ranked: number
  faces: Person[]
}

// Same player table as Players. Only send aggregates and a small set of portraits.
export async function directoryStats(db: Pick<Pool, 'query'>) {
  const { rows } = await db.query<Directory>(`
 with portraits as (
 select id,coalesce(nullif(display_name,''),name) as name,country,ranking,avatar_url,category,
 row_number() over(partition by category order by ranking nulls last,id) as pos
 from public.players where nullif(avatar_url,'') is not null and category in ('men','women')
 )
 select count(*)::int total,count(distinct upper(trim(country))) filter(where trim(country) ~ '^[A-Za-z]{2}$')::int countries,
 count(*) filter(where category='men')::int men,count(*) filter(where category='women')::int women,
 count(*) filter(where ranking>0)::int ranked,
 coalesce((select jsonb_agg(to_jsonb(p)-'pos' order by pos,category) from portraits p where pos<=3),'[]') faces
 from public.players`)
  return rows[0]
}
