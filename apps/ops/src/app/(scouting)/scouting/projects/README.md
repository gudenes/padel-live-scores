# Scouting projects

Open `/scouting/projects`, create a project, select players from the catalog, and preview/save rules. Pair rules match teammates on either side, in either order. Player, pair, tier, round and inclusive Madrid date rules support AND/OR. At least one rule is required. This version covers official tournament matches; private matches are not included. Byes, walkovers and cancelled/canceled matches are excluded from both membership and progress before any list filters or pagination. Retirements remain eligible because play may have occurred; missing scores alone do not establish that a match was unplayed.

Membership is evaluated from current database records each time the project opens, refreshes, or regains focus. There is no snapshot of match IDs and no copying/deleting scouting records. A status filter affects the displayed page, not project totals or membership. Video progress uses the saved score phase; legacy admin sessions are replayed, with invalid sessions labeled “Needs review.” Official finished status does not imply completed scouting. Projects reuse CompactMatchCard in its list layout, including official set scores, linked players/pairs, avatars, scouting links and match duration. List filters for round and duration apply before pagination and do not change the saved definition or overall progress. Sort by date or duration; missing durations sort last. Choose 50, 100 or 250 matches per page (250 by default).

## Local preview

From the repository root: `python3 scripts/dev-local.py admin`. Open `http://127.0.0.1:3014/scouting/projects` and sign in normally. Use this checkout's own `apps/ops/.env.local` for catalog/auth configuration.

When both `NODE_ENV=development` and `PADEL_LOCAL_PREVIEW=1`, definitions are saved atomically to `apps/ops/.local/scouting-projects/`, in separate files per authenticated account. This mode never writes project definitions to the connected database. The normal scouting links still open the existing scouting workspace.

Outside explicit local preview, definitions use the account-owned `scouting_projects` table. Apply migration `20261128220000_scouting_projects.sql` through the normal release process before deploying. This task does not apply that migration to production. Local definitions are not automatically migrated to an account's hosted projects.

All endpoints require scouting/report access and the signed-in account header. POSTs require a valid origin. Saved edits use revisions to reject stale updates; deleted IDs remain tombstones. Deleting a project only deletes its saved definition.

## Validation

Run the Projects, project API, scouting project library, scouting permissions, and scouting navigation tests with the ops Vitest config. The SQL tests run against isolated PGlite databases. Browser fixture checks exercise the actual Projects component with mocked API responses; authenticated end-to-end verification requires a normal local sign-in.

## Live sharing

Apply 20261222143000_scouting_project_shares.sql before releasing the admin.
An administrator can open a project they own, choose Share and give access to
an active, linked staff email. No email is sent. The recipient sees the live
definition under Shared with you. Refresh or refocus to see saved changes.
Temporary list filters are personal. Only the owner can edit or delete the rules
or remove access. Scouting sessions keep the existing assignment checks.

The share handle is scoped to the signed-in recipient. Links alone grant no
access. Suspending staff hides shares, restoring staff restores them, and
removing access in Share permanently revokes that handle. Deleted projects
are excluded from all lists. Local file previews do not support sharing.
