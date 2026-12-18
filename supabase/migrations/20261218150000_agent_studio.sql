-- Private to the Admin server. Each revision is a complete, recoverable snapshot.
create schema if not exists agent_studio;
revoke all on schema agent_studio from public, anon, authenticated;
create table if not exists agent_studio.versions (
  profile text not null check (profile in ('admin','vision','hub')),
  revision integer not null check (revision>0),
  settings jsonb not null,
  created_at timestamptz not null default now(),
  operator_id text not null,
  primary key(profile,revision)
);
create table if not exists agent_studio.preferences (
  profile text not null check (profile in ('admin','vision','hub')),
  operator_id text not null,
  content text not null check (char_length(content)<=2000),
  primary key(profile,operator_id)
);
revoke all on all tables in schema agent_studio from public,anon,authenticated;
