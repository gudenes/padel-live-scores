-- Diagnostic proposals freeze an annotation revision; they never modify human annotations.
create table if not exists public.lab_vision_ai_reviews (
 id uuid primary key,
 annotation_id uuid not null,
 prompt_version text not null,
 taxonomy_version text not null,
 created_by text not null,
 status text not null check (status in ('queued','running','complete','failed')),
 attempts integer not null default 0 check (attempts between 0 and 3),
 attempt_id uuid,
 started_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 payload jsonb not null,
 unique(annotation_id,prompt_version,taxonomy_version)
);
create index if not exists lab_vision_ai_reviews_annotation on public.lab_vision_ai_reviews(annotation_id,created_at);
create index if not exists lab_vision_ai_reviews_paging on public.lab_vision_ai_reviews(created_at,id);
-- An append-only start ledger makes retry attempts count toward the hourly bound.
create table if not exists public.lab_vision_ai_review_attempts (
 id uuid primary key,
 review_id uuid not null references public.lab_vision_ai_reviews(id),
 started_by text not null,
 started_at timestamptz not null default now(),
 finished_at timestamptz,
 payload jsonb not null default '{}'::jsonb
);
create index if not exists lab_vision_ai_review_attempts_operator on public.lab_vision_ai_review_attempts(started_by,started_at);
alter table public.lab_vision_ai_reviews enable row level security;
alter table public.lab_vision_ai_review_attempts enable row level security;
revoke all on public.lab_vision_ai_reviews,public.lab_vision_ai_review_attempts from anon,authenticated;
