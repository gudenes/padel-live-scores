-- An upload and its durable work item are one insert/update. Historical clips stay unchanged.
alter table public.vision_shot_library
  add column analysis jsonb check (analysis is null or analysis->>'state' in ('Queued','Processing','Ready','Failed')),
  add column analysis_due timestamptz,
  add column analysis_claim uuid,
  add column analysis_assets uuid,
  add column analysis_samples jsonb,
  add column suggestion jsonb;
create index vision_shot_analysis_due on public.vision_shot_library(analysis_due)
  where analysis_due is not null;
