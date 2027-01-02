-- One welcome per account and release, independent of analytics preferences.
create table if not exists public.scouting_home_welcome (
  user_id uuid not null references public.users(id) on delete cascade,
  release_key text not null,
  first_visit_at timestamptz not null default now(),
  primary key (user_id, release_key)
);
alter table public.scouting_home_welcome enable row level security;
revoke all on public.scouting_home_welcome from anon, authenticated;
grant select, insert on public.scouting_home_welcome to service_role;
