# Sports data MCP access

Implemented on `codex/sports-mcp-access`. No migration, credential provisioning,
invitation, merge or deployment is performed by this change.

## Admin workflow

Open **MCP Data Access** in the admin navigation (`/mcp-access`). Enter the
invitee's email and grant access. Copy the one-time token and send it privately.
The email labels the grant; this first version uses possession of the token,
not email verification or browser OAuth. It does not create an admin account,
and does not send email. Each person gets a separate token.

The server URL is `https://admin.padelnachos.com/api/mcp` once deployed. Connect
using Streamable HTTP and the header `Authorization: Bearer YOUR_TOKEN` in a
client supporting custom authentication headers. OAuth-only clients are not
supported by this version. Never place the token in the URL or a committed file.

Tokens expire after 90 days. Rotate replaces the old token immediately and
restarts expiry. Revoke rejects subsequent requests. In-flight queries may
finish in Postgres, but access is checked again before their results are returned.
Revocation cannot remove data someone has already retrieved. Grant again creates
a fresh token; the old token never reactivates. Access is independent of team
viewer/scouter/admin permissions.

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
   workflow, and apply the migration as the schema owner on the shared database.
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

- 51 focused tests passed across MCP, admin navigation and role permissions.
- ESLint passed for the new MCP service, routes and admin controls.
- Desktop and 390 px mobile previews exercised the actual client component with
  mocked access responses; granting and showing the one-time token worked with
  no horizontal overflow. This was not a live authenticated admin session.
- The full Next.js production build (including TypeScript and page generation) passed with webpack after
  updating this branch to main `cf41d698` (which includes the unrelated player-view
  route type fix). Webpack was used locally because the shared root node_modules
  symlink is outside Turbopack's filesystem root.
