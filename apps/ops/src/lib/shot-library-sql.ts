const columns = 'evidence,review,revision,media is not null as playable,bundle'
export const listShots =
  'select ' + columns + ' from public.vision_shot_library order by id'
export const loadShot =
  'select ' + columns + ',original from public.vision_shot_library where id=$1'
export const history =
  'select revision,review,evidence,reviewed_at from public.vision_shot_review_log where id=$1 order by revision desc limit 25'
export const importShots = `
insert into public.vision_shot_library(id,evidence,original,updated_by)
select item->>'id',item,item,$2 from jsonb_array_elements($1::jsonb) item
on conflict(id) do nothing returning id`
export const createShot = `
insert into public.vision_shot_library(id,evidence,original,updated_by,media)
values($1,$2::jsonb,$2::jsonb,$3,$4)
on conflict(id) do nothing returning ${columns}`
export const attachVideo = `
update public.vision_shot_library set media=$3, revision=revision+1, updated_at=now(),updated_by=$4
where id=$1 and revision=$2 and media is null returning ${columns}`
function edit(correct: boolean) {
  return `
with changed as (
 update public.vision_shot_library set review=$3::jsonb, revision=revision+1, updated_at=now(),updated_by=$4
 ${correct ? ', evidence=$5::jsonb' : ''}
 where id=$1 and revision=$2 and (evidence->>'scope'<>'Hold' or $3::jsonb->>'status'<>'Reviewed')
 returning *
), history as (
 insert into public.vision_shot_review_log(id,review,evidence,revision,reviewer)
 select id,review,evidence,revision,updated_by from changed
)
select ${columns} from changed`
}
export const reviewShot = edit(false)
export const correctShot = edit(true)
