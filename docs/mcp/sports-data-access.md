# Sports data MCP access


## Admin workflow

Open **MCP Data Access** in the admin navigation (`/mcp-access`). Enter the
invitee's email and grant access. Share the server URL:
`https://admin.padelnachos.com/api/mcp`.

### Claude and ChatGPT

Use a custom remote MCP connection with OAuth and **dynamic/automatic client
registration**. Leave client ID and secret empty. This server supports DCR,
not Client ID Metadata Documents (CIMD); in Claude choose **Register automatically**
rather than the published-identity option. In ChatGPT select OAuth/DCR when adding
the server; availability of custom connections depends on the account/workspace.

The invitee follows the sign-in screen, verifies the invited email using Google
or an email link, and approves read-only access. This does not grant admin access.
No invitation email is sent when an admin creates a grant. The sign-in link is
sent only when the invitee requests it.

OAuth uses S256 PKCE, exact registered Claude/ChatGPT callback URIs, issuer
identification, five-minute single-use authorization codes, one-hour access
tokens and rotating 30-day refresh tokens. The access grant itself expires after
90 days. Both requests and token refresh check the current grant and its token
version; administrator revocation/rotation invalidates existing OAuth connections.
The resource and scope are fixed to this sports server and `sports:read`.

### Other clients / optional manual tokens

The admin can also copy a one-time token and share it privately with the invited
person. Use Streamable HTTP and `Authorization: Bearer YOUR_TOKEN` in a client
supporting custom headers. Manual tokens are bearer credentials: anyone holding
one can use it. They expire after 90 days. Never put tokens in URLs or committed
files. No plaintext tokens are persisted.

Rotate replaces the manual token and invalidates OAuth connections. Revoke blocks
further requests and refreshes. In-flight database queries may finish, but access
is rechecked before results are returned. Revocation cannot remove data someone
has already retrieved. Grant again issues a fresh token; old tokens stay invalid.
Access is independent of team viewer/scouter/admin permissions.

## Available tools

- `sports_schema`: discovers the deployed views and their columns.
- `query_sports`: accepts a single guarded PostgreSQL SELECT, including joins,
  subqueries, aggregate functions, CASE, JSON field extraction, ordering and
  pagination. No writes, arbitrary functions, schemas, custom CTEs, UNION or
  window functions. Allowed scalar/aggregate functions are listed in `sql.ts`.

Example, after inspecting the schema:

```sql
SELECT p.name, count(*) AS matches
FROM players p JOIN matches m ON p.id IN
(m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id)
GROUP BY p.name ORDER BY count(*) DESC LIMIT 20
```

There are 200 rows per response, a 256 KB result cap, 16 KB request cap,
six-second statement timeout, and 60 HTTP requests/minute/token. Use aggregates
for totals, and stable unique ordering with LIMIT/OFFSET for exports. Multiple
pages are not a single snapshot: live data can change while paging. Raw JSON
scouting documents may require selecting individual fields to stay under the
response cap. Data completeness varies; NULL is not zero. Official scores and
operator observations are separate sources.

## Data scope

The migration freezes the columns of 39 explicitly selected sports relations:
players, tournaments, matches, sets, games, points, match statistics, seasons,
ranking snapshots, season statistics, earnings, entries, draws, projections,
coaches and coach links, player birthplaces, equipment, odds, World Cup archive,
teams/rosters/fixtures/league standings, and official/private scouting sessions.
All rows in these views are available to every active MCP grant, including
amateur and private scouting sports records. There is no per-match restriction.

The authoritative relation list is in `20261128230000_sports_mcp.sql`.
Credentials, account tables, staff identity columns, internal notes, raw ingestion
payloads/HTML, signed scouting video source URLs, commerce and operational data
are excluded. Scouting event documents and sports JSON payloads are included.
New tables/columns require an explicit reviewed migration; they are not exposed
automatically. The migration fails if a required source relation is missing.

## Database boundary

A dedicated `sports_mcp_login` must be used through `MCP_DATABASE_URL`.
It has no inherited reader permissions and no password until provisioning.
The application refuses a different database identity. Each query runs inside
`BEGIN READ ONLY`, switches locally to `sports_mcp_reader`, and uses only
`sports_mcp` and `pg_catalog` in its search path. The reader has SELECT on the
sports views, never write permission. Views use their owner to read curated
source relations, including data normally private to the admin. They are not
Supabase public API endpoints and the schema must not be added to exposed schemas.

The SQL AST allowlist is an additional boundary: it blocks calls to privileged
public functions, system catalog reads, writes, transaction control and unsafe
casts. View grants alone do not restrict PostgreSQL's built-in PUBLIC privileges;
do not distribute the database password or offer direct arbitrary SQL access.
Only the server-side MCP service uses this credential.

The existing admin database connection manages grants, SHA-256 token hashes,
quotas and audit events. Plaintext tokens are never persisted. Access changes
are serialized with the existing team-access lock and recheck the actor's admin
privilege inside the transaction. Tool events log grant ID, operation and status,
not SQL text or result data. Consider periodic audit retention as usage grows.

## Deployment checklist (later, separately authorized)

1. Reconcile the deployed versions, review this branch, merge through the normal
   workflow, and apply both `20261128230000_sports_mcp.sql` and
   `20261128231000_sports_mcp_oauth.sql` as the schema owner on the shared database.
2. Set a strong random password for `sports_mcp_login` through the database's
   credential-management process; do not put it in migration files or logs.
3. Configure the admin service's `MCP_DATABASE_URL` for this login with verified
   TLS. For Supabase, also configure `MCP_DATABASE_CA_CERT` with the PEM root
   certificate supplied by Supabase. MCP always verifies the certificate and
   hostname; URL SSL options cannot disable that verification. Use a direct or compatible session/transaction pool connection; the
   transaction-local role and settings must stay on one backend for the transaction.
   Supabase pool usernames may include a project suffix; PostgreSQL current_user
   must still resolve to `sports_mcp_login`.
4. Deploy admin using the repository's normal dry-run and deployment process.
5. Sign in as admin, grant one person access, connect a real intended MCP client,
   discover schema, run a SELECT, rotate, and confirm the old token fails. Revoke
   and verify the new token fails. No real invitee token is created by this branch.
6. Rollback access: revoke grants (or remove MCP_DATABASE_URL / disable the route).
   Drop the views, dedicated roles and grant/audit tables only after retention and
   dependency review; normal sports source tables do not need to change.

Local tests exercise the real MCP transport, SQL attack cases, token lifecycle,
quotas/expiry, admin authorization/CSRF checks and actual PostgreSQL permissions
using PGlite fixtures. They do not validate production row contents or a live
Supabase connection. Deployment still requires the smoke checks above.

## Local verification

- 57 focused tests passed across MCP, OAuth, admin navigation, role permissions and auth cookies.
- ESLint passed for the new MCP service, routes and admin controls.
- Desktop and 390 px mobile previews exercised the actual client component with
  mocked access responses; granting and showing the one-time token worked with
  no horizontal overflow. This was not a live authenticated admin session.
- The full Next.js production build (including TypeScript and page generation) passed with webpack after
  updating this branch to main `cf41d698` (which includes the unrelated player-view
  route type fix). Webpack was used locally because the shared root node_modules
  symlink is outside Turbopack's filesystem root.

## Reviewed tournament participation

Call `sports_schema` and use the following unqualified view names with `query_sports`. These views require an existing sports grant. The 2026 edition covers Premier Padel and FIP Tour through December 6. Check `through_date` and `published_at` on each release. An edition counts once when a player starts a qualifying or main draw match. Retirement after play begins counts. Registration, a bye or a walkover alone earns no credit.

```sql
SELECT category, count(*) AS players
FROM player_tournament_totals
WHERE season=2026 AND tournaments>=22
GROUP BY category ORDER BY category
```

```sql
SELECT profile_id, player, category, tournaments, premier_padel, fip_tour
FROM player_tournament_totals
WHERE season=2026 AND tournaments>=22
ORDER BY tournaments DESC, profile_id LIMIT 200 OFFSET 0
```

Repeat with OFFSET 200 for the second page. Use season and profile_id for the exact report identity. Use season and edition_id for a tournament edition. Some historical editions have no local tournament_id.

```sql
SELECT tournament, starts_on, counted, basis, source_url
FROM player_tournament_decisions
WHERE season=2026 AND verified_fip_id='P100958'
ORDER BY starts_on, edition_id
```

- `player_tournament_starts` contains only counted decisions. `player_tournament_decisions` also includes explicit exclusions. Absence of a row means there is no recorded decision. Some historical evidence lacks a public link.
- `player_identity_links` maps source UUIDs to a canonical player. The verified FIP ID is populated for specifically checked identities. Use profile_id to look up all other players. Investigate code_conflict before importing changed profiles.
- `fip_match_reviews` records exceptions and checked results, including the reviewed lineup, decision, source and reason. Check source_changed for subsequent status, winner or lineup changes. Raw scores remain available when sources disagree.
- `tournament_start_candidates` surfaces individual scored match slots from the live FIP feed. Check the tournament scope, player identity, scores and official results before approving an edition. A missing candidate does not disprove a FIP Activity start. Never add candidates to the published totals.

### Publishing a reviewed season

The existing sports MCP service discovers new views at query time. Apply the reviewed player activity migration once after the base sports MCP migration. The existing read-only role receives SELECT on six views. Only the publisher can write the underlying tables. Keep the approved JSON in restricted operations storage. The report HTML is downstream.

Use the layout in `scripts/publish-player-activity.mjs` for the arrays of editions, profiles, player_links, decisions and reviews. Include season, through_date and expected counts for profiles, starts, editions, men22 and women22. When refreshing an existing season, retain previous match reviews and provide `replaces` equal to the exact `published_at::text` value from activity_review.releases for that season. Confirm the full cohort by profile before release. Run with the authorized publisher connection in DATABASE_URL.

```sh
node --test scripts/publish-player-activity.test.mjs
node scripts/publish-player-activity.mjs approved.json
node scripts/publish-player-activity.mjs approved.json --apply
```

The first publish command rolls back. The second atomically replaces one approved season. Review any discrepancies before publishing. The reader and the automatic feed cannot approve new starts. Export the HTML from the published decisions after checking the MCP queries.
