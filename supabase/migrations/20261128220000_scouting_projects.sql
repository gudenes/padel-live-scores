-- Saved rules only: membership is evaluated against current matches on every read.
create table if not exists public.scouting_projects (
 user_id uuid not null references public.users(id) on delete cascade,
 id uuid not null,
 name text not null check(char_length(name) between 1 and 80),
 definition jsonb not null check(jsonb_typeof(definition)='object'),
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default now(),
 deleted_at timestamptz,
 primary key(user_id,id)
);
create unique index if not exists scouting_projects_active_name on public.scouting_projects(user_id,lower(name)) where deleted_at is null;
alter table public.scouting_projects enable row level security;
revoke all on public.scouting_projects from anon,authenticated;
grant all on public.scouting_projects to service_role;
