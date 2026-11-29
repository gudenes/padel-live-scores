import { pgPool } from '@/lib/db'
import type { HistoryRow, IntegrationHistory } from './integration-history'

export interface SummaryHour {
  hour: Date | string
  refreshed_at: Date | string
  rows: HistoryRow[]
}
/** Missing hours and stalled refreshes are unavailable, never fabricated zeros. */
export function historyFromSummaries(summaries: SummaryHour[], hours: 24 | 168, now = Date.now()): IntegrationHistory {
  const ordered = [...summaries].sort((a,b) => new Date(b.hour).getTime() - new Date(a.hour).getTime())
  const latest = ordered[0]
  if (!latest || now - new Date(latest.refreshed_at).getTime() > 5 * 60_000 ||
      now - new Date(latest.hour).getTime() > 65 * 60_000) throw new Error('Ingestion summaries are stale')
  const end = new Date(latest.hour).getTime()
  const byHour = new Map(ordered.map(row => [new Date(row.hour).getTime(), row]))
  const rows: HistoryRow[] = []
  for (let i=0;i<hours;i++) {
    const row = byHour.get(end - i*3_600_000)
    if (!row) throw new Error('Ingestion summary backfill is incomplete')
    rows.push(...row.rows)
  }
  return { fetchedAt: new Date(latest.refreshed_at).toISOString(), hours, rows }
}
export async function loadIntegrationHistory(hours: 24 | 168): Promise<IntegrationHistory> {
  // Only the small rollup table is read here. Raw job scans run in Padel God.
  const client = await pgPool().connect()
  try {
    await client.query('BEGIN READ ONLY')
    await client.query("SET LOCAL statement_timeout = '5s'")
    const result = await client.query<SummaryHour>(
      `select hour, refreshed_at, rows from padelgod.ingestion_hourly_summaries
       where hour <= now() and hour >= now() - interval '8 days'
       order by hour desc limit $1`, [hours])
    await client.query('COMMIT')
    return historyFromSummaries(result.rows, hours)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
}
