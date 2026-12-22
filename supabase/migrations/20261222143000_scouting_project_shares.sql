-- A share references one owner's live rules. It confers no staff or session rights.
create table if not exists public.scouting_project_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  project_id uuid not null,
  recipient_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  foreign key (owner_id, project_id) references public.scouting_projects(user_id, id) on delete cascade,
  unique (owner_id, project_id, recipient_id),
  check (owner_id <> recipient_id)
);
create index if not exists scouting_project_shares_recipient_idx on public.scouting_project_shares(recipient_id);
alter table public.scouting_project_shares enable row level security;
revoke all on public.scouting_project_shares from public, anon, authenticated;
grant select,insert,delete on public.scouting_project_shares to service_role;
