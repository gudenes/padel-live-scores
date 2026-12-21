const columns =
  'evidence,review,revision,media is not null as playable,bundle,analysis'
export const listShots =
  'select ' + columns + ' from public.vision_shot_library order by id'
export const loadShot =
  'select ' +
  columns +
  ',original,analysis_samples as samples,suggestion from public.vision_shot_library where id=$1'
export const history =
  'select revision,review,evidence,reviewed_at from public.vision_shot_review_log where id=$1 order by revision desc limit 25'
export const importShots = `
insert into public.vision_shot_library(id,evidence,original,updated_by)
select item->>'id',item,item,$2 from jsonb_array_elements($1::jsonb) item
on conflict(id) do nothing returning id`
export const createShot = `
insert into public.vision_shot_library(id,evidence,original,updated_by,media,analysis,analysis_due)
values($1,$2::jsonb,$2::jsonb,$3,$4,'{"state":"Queued","attempt":0,"mode":"new"}',now())
on conflict(id) do nothing returning ${columns}`
export const attachVideo = `
update public.vision_shot_library set media=$3, analysis='{"state":"Queued","attempt":0,"mode":"attach"}',
 analysis_due=now(), revision=revision+1, updated_at=now(),updated_by=$4
where id=$1 and revision=$2 and media is null returning ${columns}`
function edit(correct: boolean) {
  return `
with changed as (
 update public.vision_shot_library set review=$3::jsonb, revision=revision+1, updated_at=now(),updated_by=$4
 ${correct ? ', evidence=$5::jsonb' : ''}
 where id=$1 and revision=$2 and analysis_due is null and (evidence->>'scope'<>'Hold' or $3::jsonb->>'status'<>'Reviewed')
 returning *
), history as (
 insert into public.vision_shot_review_log(id,review,evidence,revision,reviewer)
 select id,review,evidence,revision,updated_by from changed
)
select ${columns} from changed`
}
export const reviewShot = edit(false)
export const correctShot = edit(true)

export const claimShot = `
with candidate as (
  select id from public.vision_shot_library
  where analysis_due<=now()
    and not exists (select 1 from public.vision_shot_library
      where analysis->>'state'='Processing' and analysis_due>now())
  order by analysis_due asc limit 1 for update skip locked
)
update public.vision_shot_library s
set analysis_claim=$1, analysis_due=now()+interval '7 minutes',
 analysis=analysis || jsonb_build_object('state','Processing','attempt',(analysis->>'attempt')::int+1)
from candidate where s.id=candidate.id
returning s.id,s.media,s.evidence,s.revision,s.analysis`

// Ignore expired workers and keep an attached reference's manual measurements intact.
export const finishShot = `
update public.vision_shot_library
set analysis_assets=analysis_claim, analysis=$4::jsonb, analysis_due=null, analysis_claim=null, bundle=true,
 analysis_samples=$5::jsonb,suggestion=$6::jsonb,
 evidence=case when analysis->>'mode'='new' then $6::jsonb else evidence end,
 original=case when analysis->>'mode'='new' then $6::jsonb else original end,
 revision=revision+1,updated_at=now()
where id=$1 and analysis_claim=$2 and revision=$3 returning id`

export const failShot = `
update public.vision_shot_library
set analysis_claim=null,analysis=$3::jsonb,
 analysis_due=case when $3::jsonb->>'state'='Queued' then now()+interval '15 seconds' else null end
where id=$1 and analysis_claim=$2 returning id`

export const retryShot = `
update public.vision_shot_library
set analysis=jsonb_build_object('state','Queued','mode',case when analysis->>'mode'='new' and evidence=original and review->>'status'='Pending' then 'new' else 'attach' end,'attempt',0),
 analysis_due=now(),revision=revision+1,updated_at=now(),updated_by=$3
where id=$1 and revision=$2 and media is not null and analysis->>'state'='Failed'
returning ${columns}`
