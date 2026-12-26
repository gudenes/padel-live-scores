-- A first import is immutable even if a human later edits the normal video session.
create table public.operator_video_scouting_ultra_sources (
  match_id uuid primary key references public.matches(id),
  run_id uuid unique not null,
  video_id uuid not null references public.match_video_uploads(id),
  job_id uuid not null references public.lab_vision_jobs(id),
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  freeze_sha256 text unique not null check (freeze_sha256 ~ '^[0-9a-f]{64}$'),
  parent_sha256 text check (parent_sha256 ~ '^[0-9a-f]{64}$'),
  archive_sha256 text not null check (archive_sha256 ~ '^[0-9a-f]{64}$'),
  archive_gzip bytea not null check (octet_length(archive_gzip) between 1 and 16000000),
  imported_by uuid not null references public.users(id),
  imported_at timestamptz not null default now()
);
alter table public.operator_video_scouting_ultra_sources enable row level security;
revoke all on public.operator_video_scouting_ultra_sources from public, anon, authenticated, service_role;
grant select,insert on public.operator_video_scouting_ultra_sources to service_role;
