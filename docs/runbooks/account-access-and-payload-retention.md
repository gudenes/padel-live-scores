# Account access and raw-payload retention

These are two independent rollouts. The database migrations do not run the worker. **Do not apply the account migration to a project still serving the old browser code.** Older bundles can lose profile, referral, badge, bookmark and notification features once direct access is removed. Capacitor loads the deployed site, but already-open tabs and WebViews can retain old JavaScript.

## Before release

- Run `./scripts/session-check.sh`. Compare the target project and release with the approved revision. Check the migration ledger and unrelated pending migrations. Apply only the reviewed changes.
- In an isolated environment, verify a recent backup can be restored. Confirm the 14-day replay window, the actual dedup heartbeat (default seven days), and any data holds. If a body must be retained for investigation, export and verify it privately before enabling deletion.
- Set `RAW_PAYLOADS_PRUNE_DRY_RUN=true` or disable `ENABLE_RAW_PAYLOADS_PRUNE` before merging. Padel God automatically deploys from main. The old deployment attempted real deletions. The new deployment needs the new RPC for real runs.
- Compare request failure rates, score freshness and p95 latency with a representative pre-release period. Use two ordinary staging accounts with different profiles, one signed-out visitor and one editorial account.

## Account access

1. Deploy the web release first. Use the repository deploy script from clean main, first with `--dry-run`. Verify the served SHA, sign-in, profile refresh, menu counts, streaks, both profile variants, invitations and PadelGenius opt-in. Confirm the server's Auth.js database role can read the six tables after RLS, create a referral and insert an opt-in. The server role needs ownership or RLS bypass. The service client still handles operations such as guest ratings. The new summary route derives identity from Auth.js. Its account header only rejects stale tabs.
2. Check for remaining callers of the old direct API, including mobile clients and older bundles. Reload them or move them to the new release. Once the new app is serving traffic, apply `20261220120000_protect_account_and_feed_tables.sql` as one transaction. A lock timeout or unexpected privilege aborts the cutover. Check that the eight tables have RLS enabled, the six account tables deny API roles, and feeds still serve their projected columns. Never make a service key available to a client.
3. Verify the following in staging after the migration, then smoke-test approved production flows with test accounts.

| Flow | Expected result |
|---|---|
| Signed out | Published news and highlights are visible. Hidden, future and raw article fields are unavailable. Guest match ratings still work through the API. |
| Account A and B | Only each account's own summary loads. A stale tab cannot read or change the other account. Switching accounts clears prior counts and share links. |
| Invitation | A new user receives one stable code, including concurrent opens. Logged-out visitors see name and avatar. Self-invitations and malformed codes show no preview. |
| Profile | Edit name and country, reopen menu, check follow counts, activity, badge updates and both legacy and beta profile pages. |
| Interest | Opt in twice and confirm only one membership exists. |
| Server | Confirm signup, match rating totals, article-click tracking, editorial ingestion, admin operations, account export and deletion with synthetic data. |

4. Compare browser 401/403/409 and server 5xx rates. Verify the Security Advisor findings for these objects after its refresh. If a regression appears, keep the access controls and restore the affected server-backed route. Rolling back to a build that needs anonymous table access will break those features. Do not blanket-regrant access.

## Retention

1. Apply `20261220121000_bounded_raw_payload_prune.sql`. The function runs as the invoking role. Only the service role gets an API execution grant. Confirm PostgREST has reloaded its schema. The admin worker trigger remains read-only. Check the candidate count and a sample of the oldest timestamps before enabling scheduled writes.
2. In staging, call the RPC with a batch of 250. Compare counts, oldest timestamps and a sample of retained IDs. Verify the rollback path, then repeat against the same cutoff. There should be no deletions from scrape jobs, match snapshots or the latest-hash table. Exercise a locked oldest row and a timeout.
3. After recovery checks and deletion approval, enable the daily 03:00 UTC run with `ENABLE_RAW_PAYLOADS_PRUNE=true` and `RAW_PAYLOADS_PRUNE_DRY_RUN=false`. Watch the first batch. Each RPC commits separately. At most 500 batches start per run, with a five-minute issuance budget and 100 ms between commits. A server cancellation halves the next batch up to three times. Conflicts and ambiguous failures stop the run. There is no fallback to a day-wide delete.
4. Review the oldest timestamp and committed row counts after each pass. The initial maximum is 125,000 rows per run before retries or time limits. A 2.82 million row backlog therefore requires at least 23 passes plus new arrivals. Do not parallelize catch-up. Track disk headroom, WAL, replication lag, I/O, vacuum activity and live score latency. Pause on stalled progress, unexpected errors or user-facing degradation. After catch-up, monitor for oldest age above 15 days.
5. For a stop, disable the schedule and verify the current worker has drained or stopped. Already committed rows require recovery from an independently restored backup. Restore only affected IDs after comparison. Avoid reverting the entire live database. Reclaimed space can be reused internally. This release does not shrink the disk or change compute.

## Reproduce the checks

From the repository root with project dependencies installed, run the web TypeScript check and the focused regression tests. Run worker tests in the worker package.

```sh
npx tsc --noEmit
npx vitest run src/lib/__tests__/account-retention-db.test.ts src/app/api/me/summary/route.test.ts src/components/__tests__/account-access.test.tsx
cd padelgod
npm run typecheck
npm test -- --maxWorkers=2
```

The embedded database tests use synthetic data, exercise both migrations twice, and include a rollback and resume. They do not prove a hosted backup restore, a deployed browser session or production throughput.
