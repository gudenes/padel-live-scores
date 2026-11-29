# Ingestion dashboard summaries

The admin reads `padelgod.ingestion_hourly_summaries`, never raw scrape jobs. One row stores one UTC hour's grouped counts, durations, failure categories and latest attempts. Empty hours are recorded explicitly. No URLs or raw errors are stored in the summary. Cards and charts use the same 24 hourly buckets (current hour partial); the seven-day chart uses 168.

Padel God's `ingestion-summary-writer` runs every minute. It refreshes current/previous hours, two oldest pending hours, up to three missing hours and one oldest completed hour. Each RPC replaces one hour atomically under an advisory lock. Late completions and subsequent corrections are eventually reconciled. No trigger or synchronous extra write is added to ingestion. Retention is eight days. Missing coverage or a current summary more than five minutes old is unavailable, not zero activity.

## Rollout

1. Apply `supabase/migrations/20261129170000_ingestion_hourly_summaries.sql` before deploying the worker/admin.
2. With the production `DATABASE_URL` supplied securely, run `node scripts/backfill-ingestion-summaries.mjs 168`. It commits each hour separately, is safe to rerun, and reports failed hours without printing credentials.
3. Merge and verify Padel God's automatic deployment. Check `ingestion-summary-writer` results for failed buckets. Verify the admin's deployed revision separately.
4. Verify both 24-hour and seven-day history, ingestion cards, and periodic refresh. Compare summary counts with a bounded raw-job hour sample. Normal dashboard reads should take milliseconds and must not query `scrape_jobs`.

If a refresh repeatedly fails, check its hour and database error code. Retry the backfill for transient failures. Do not increase the dashboard timeout or fall back to raw-log scans. The summary table may safely remain in place if application code is rolled back; previous raw-log readers will still have their original performance problem.
