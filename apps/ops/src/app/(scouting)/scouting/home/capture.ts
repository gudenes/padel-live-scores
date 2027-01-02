import type { Pool } from 'pg'

import type { Capture } from './capture-totals'
// Count only primary observations. Never add nested copies of the final shot,
// player summaries, UI telemetry, derived metrics or tracking frames.
export const captureSql = `
with reports as (
 select document from public.operator_video_scouting_sessions where score->>'phase'='finished' and ($1::uuid[] is null or match_id=any($1))
 union all
 select document from public.operator_manual_video_scouting_sessions where score->>'phase'='finished' and $1::uuid[] is null
), rallies as (
 select r from reports cross join lateral jsonb_array_elements(document->'rallies') r
 where jsonb_typeof(r->'point')='object' and (r->>'undone') is distinct from 'true'
)
select (select count(*)::int from reports) reports,
 count(*) filter(where r#>>'{point,outcome}' in ('winner','forced','unforced','double_fault','net_post'))::int outcomes,
 (count(*) filter(where jsonb_typeof(r#>'{start,time}')='number')+
  count(*) filter(where jsonb_typeof(r#>'{end,time}')='number'))::int timing,
 coalesce(sum((select count(*) from jsonb_each_text(coalesce(nullif(r#>'{point,opening}','null'::jsonb),'{}'::jsonb)) f
  where f.key in ('servePlacement','serveDepth','bodyServe','sideGlass','bounceX','bounceY','firstFaultReason','secondFaultReason','returnType','returnTechnique','returnDirection','returnDepth','returnGlass')
  and f.value not in ('','unknown','unclear'))),0)::int openings,
 coalesce(sum((select count(*) filter(where t->>'player' in ('0','1','2','3'))+
  count(*) filter(where jsonb_typeof(t#>'{snapshot,time}')='number')
  from jsonb_array_elements(r->'touches') t)
  +case when r#>>'{observations,serve,player}' in ('0','1','2','3') then 1 else 0 end
  +case when jsonb_typeof(r#>'{observations,serve,t}')='number' then 1 else 0 end),0)::int contacts,
 coalesce(sum((select count(distinct a->>'index') filter(where a->>'shot' not in ('','unknown','unclear'))+
  count(distinct a->>'index') filter(where a->>'side' in ('forehand','backhand'))
  from jsonb_array_elements(r#>'{observations,taps}') a)
  +case when r#>>'{observations,serve,side}' in ('forehand','backhand') then 1 else 0 end),0)::int annotations
from rallies`

// Share the aggregate across Home requests. A revision change invalidates it.
let cache: { version: string; data: Promise<Capture> } | undefined
export async function captureStats(db: Pick<Pool, 'query'>) {
  const sample = await trackingStats(db).catch(() => null)
  const { rows } = await db.query<{ version: string }>(`
 select md5(string_agg(id||':'||revision||':'||updated_at,',' order by id)) version from (
 select 'm'||match_id id,revision,updated_at from public.operator_video_scouting_sessions where score->>'phase'='finished'
 union all select 'p'||match_id,revision,updated_at from public.operator_manual_video_scouting_sessions where score->>'phase'='finished'
 ) v`)
  const version = rows[0].version + '/' + (sample?.ids.join(',') ?? 'all')
  if (cache?.version !== version) {
    const data = db
      .query<Capture>(captureSql, [sample?.ids ?? null])
      .then((result) => result.rows[0])
      .catch((e) => {
        if (cache?.version === version) cache = undefined
        throw e
      })
    cache = { version, data }
  }
  const counts = await cache.data
  if (!sample || sample.reports !== counts.reports) return counts
  const { reports, playerSeconds, poses, minHz, maxHz } = sample
  return { ...counts, tracking: { reports, playerSeconds, poses, minHz, maxHz } }
}

// Match each finished report to a single analysis of its actual video. Respect the
// imported job for Ultra reports, even if the same video was processed again.
async function trackingStats(db: Pick<Pool, 'query'>) {
  const { rows } = await db.query<import('./capture-totals').Tracking & { ids: string[] }>(`
 with selected as (
 select distinct on (s.match_id) s.match_id,j.result#>'{viewer,manifest}' as manifest
 from public.operator_video_scouting_sessions s
 left join public.operator_video_scouting_ultra_sources u using(match_id)
 join public.lab_vision_jobs j on j.video_id::text=s.document#>>'{setup,processedVideoId}'
 and (u.job_id is null or j.id=u.job_id)
 where s.score->>'phase'='finished' and j.status='complete'
 order by s.match_id, j.updated_at desc, j.id
 ), eligible as (
 select match_id, (manifest->>'poseTrackingHz')::int as hz, sum((v->>'observed_s')::numeric) as seconds
 from selected cross join lateral jsonb_each(manifest->'performance') f(k,v)
 where manifest->>'partial'='false' and manifest->>'poseTrackingHz' in ('25','30')
 and jsonb_typeof(v->'observed_s')='number' and (v->>'observed_s')::numeric>=0
 group by match_id, hz having count(*)=4 and sum((v->>'observed_s')::numeric)>0
 )
 select array_agg(match_id order by match_id) ids,count(*)::int as reports,sum(seconds)::float8 as "playerSeconds",
 sum(seconds*hz)::float8 as poses,min(hz) as "minHz",max(hz) as "maxHz" from eligible`)
  return rows[0]?.reports ? rows[0] : null
}
