-- Private references. Object keys are resolved by the authenticated media route only.
create table public.vision_shot_library (
  id text primary key,
  evidence jsonb not null check (jsonb_typeof(evidence)='object' and evidence->>'id'=id),
  original jsonb not null check (original->>'id'=id),
  review jsonb not null default '{"status":"Pending","grade":"Unrated","notes":""}',
  media uuid,
  bundle boolean not null default false check (not bundle or media is not null),
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null
);
create table public.vision_shot_review_log (
  id text not null references public.vision_shot_library(id),
  revision integer not null,
  review jsonb not null,
  evidence jsonb not null,
  reviewer text not null,
  reviewed_at timestamptz not null default now(),
  primary key (id,revision)
);
alter table public.vision_shot_library enable row level security;
alter table public.vision_shot_review_log enable row level security;
revoke all on public.vision_shot_library, public.vision_shot_review_log from public, anon, authenticated;
