-- Only a database administrator can provision an approval. No public API.
create table public.scout_google_link_approvals (
  user_id uuid primary key references public.users(id) on delete cascade,
  email text not null unique check (email=lower(trim(email)) and email like '%@gmail.com'),
  approved_by uuid not null references public.users(id),
  grant_updated_at timestamptz not null,
  approved_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_at timestamptz,
  check (approved_by<>user_id),
  check (expires_at>approved_at and expires_at<=approved_at + interval '14 days')
);
alter table public.scout_google_link_approvals enable row level security;
revoke all on public.scout_google_link_approvals from public, anon, authenticated, service_role;
