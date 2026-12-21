-- The private Vision gateway only persists the selected contact ID.
-- Some installations run the match database without the Vision control plane.
do $$
begin
  if to_regnamespace('vision_control') is not null and to_regrole('vision_control_app') is not null then
    create table vision_control.vision_clip_contacts (
      owner_id text not null,
      job_id text not null,
      contact_id text not null check(length(contact_id) between 1 and 100),
      created_at timestamptz not null default now(),
      primary key(owner_id,job_id)
    );
    revoke all on vision_control.vision_clip_contacts from public, anon, authenticated;
    grant select,insert on vision_control.vision_clip_contacts to vision_control_app;
    alter table vision_control.vision_clip_contacts enable row level security;
    create policy vision_contact_read on vision_control.vision_clip_contacts
      for select to vision_control_app using (true);
    create policy vision_contact_insert on vision_control.vision_clip_contacts
      for insert to vision_control_app with check (true);
  end if;
end $$;
