# Player profile data contract

The saved match detail is authoritative. Never import research reports, comparisons, archives or separate profile releases into player statistics. A future publication must create or update the actual match detail to affect profiles. The presence of a match in the tournament schedule or a tracking job alone is insufficient.

The new analysis tabs use completed canonical match sessions in the selected season, with the same video-over-admin precedence as reportSession. A completed scouting score and recorded eligible rallies are required. Sessions with score adjustments can have partial coverage. Manual matches and unfinished scouting stay outside these tabs. The existing season overview and saved scouting archive retain their original scope.

## Calculation and publication

- The scouting intelligence snapshot projects saved sessions into scored rallies. A profile request aggregates those rallies for one player and season. Switching tabs reuses the loaded result.
- Positions only enrich contacts where the current published shot map matches the session revision, roster slot, rally, touch index and shot. Missing positions stay outside zone rankings. Conversions count direct winners and opponent errors on the very next contact. Point win rates count distinct rallies.
- The match movement publisher computes profile-v1 from its own saved session and observed tracking in the same pass for all linked players. It stores one compact private summary per match tracking version. The version includes the job, source video, processing timestamp, viewer prefix and saved scouting revision. Profile reads do not rebuild tracking. No separate player release or environment switch is needed.
- Old versions are ineligible after a revision changes. Republish movement for that job to fill an absent summary. The existing publisher reuses completed reports and can add the profile summary to an older report without replacing the match overview. Missing tracking leaves scored outcomes available.

Net covers 0 to under 4 m, transition 4 to under 7 m and back court 7 to 10 m. Overall movement includes observed time between rallies. The role split uses complete samples within timed scored points. First sightings establish a baseline and a zone change needs 0.5 s of continuous observation.

## Release verification

Run the scouting intelligence, profile and movement-publication tests and the production build. With a configured staging database, run the opt-in stored-parity test. Compare a newly published match to all four profiles, then correct the session and verify older positions and movement are excluded. Check that research-only matches contribute nothing. Confirm season changes, permissions and missing data states.

Use the existing scripts/publish-movement-report.ts entry point for older eligible tracking jobs. Its default mode writes locally. After staging verification and approval, use the normal match publication workflow for production backfill. No database migration or research archive upload is required.
