-- Workspace names are independent of public identities and sign-in credentials.
create table if not exists public.scouting_staff_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80)
);
alter table public.scouting_staff_profiles enable row level security;
revoke all on public.scouting_staff_profiles from anon, authenticated;
grant select, insert, update on public.scouting_staff_profiles to service_role;
