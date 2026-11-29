import type { SupabaseClient } from '@supabase/supabase-js';
import type { Logger } from 'pino';

export interface SummaryHour { hour: string; refreshed_at: string; pending: boolean }
const HOUR = 3_600_000;
/** Current/previous hour first, late completions next, then bounded backfill.
 * Reconcile one oldest completed bucket too, so subsequent corrections are picked up.
 */
export function summaryHoursToRefresh(rows: SummaryHour[], now: Date): string[] {
  const end = Math.floor(now.getTime() / HOUR) * HOUR;
  const wanted = Array.from({ length: 168 }, (_, i) => new Date(end - i * HOUR).toISOString());
  const byHour = new Map(rows.map(row => [new Date(row.hour).toISOString(), row]));
  const pending = rows.filter(r => r.pending && wanted.includes(new Date(r.hour).toISOString()))
    .sort((a, b) => Date.parse(a.refreshed_at) - Date.parse(b.refreshed_at)).slice(0, 2);
  const oldest = rows.filter(r => !r.pending && wanted.includes(new Date(r.hour).toISOString()))
    .sort((a, b) => Date.parse(a.refreshed_at) - Date.parse(b.refreshed_at)).slice(0, 1);
  return [...new Set([
    ...wanted.slice(0, 2), ...pending.map(r => new Date(r.hour).toISOString()),
    ...wanted.filter(h => !byHour.has(h)).slice(0, 3), ...oldest.map(r => new Date(r.hour).toISOString()),
  ])];
}
export async function runIngestionSummaryWriter(deps: { supabase: SupabaseClient; logger: Logger; now?: () => Date }) {
  const now = (deps.now ?? (() => new Date()))();
  const { data, error } = await deps.supabase.schema('padelgod').from('ingestion_hourly_summaries')
    .select('hour,refreshed_at,pending').gte('hour', new Date(now.getTime() - 8 * 24 * HOUR).toISOString());
  if (error) throw new Error(`Ingestion summary read failed: ${error.code}`);
  let refreshed = 0;
  let failed = 0;
  for (const hour of summaryHoursToRefresh(data ?? [], now)) {
    const result = await deps.supabase.rpc('refresh_ingestion_hour', { p_hour: hour });
    if (result.error) {
      failed++;
      deps.logger.warn({ hour, code: result.error.code }, 'Ingestion summary hour failed');
    } else refreshed++;
  }
  return { refreshed, failed };
}
