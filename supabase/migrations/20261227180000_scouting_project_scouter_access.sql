-- A non-null handle makes the owner's live project readable by active scouters.
-- No copies, changes to staff grants, or exposure of the owner's project UUID.
alter table public.scouting_projects add column if not exists scouter_share_id uuid;
create unique index if not exists scouting_project_scouter_share_idx
  on public.scouting_projects(scouter_share_id) where scouter_share_id is not null;
