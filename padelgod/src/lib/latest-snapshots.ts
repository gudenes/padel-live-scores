import type { SupabaseClient } from '@supabase/supabase-js';

type Stream = 'results' | 'oop' | 'entry_list';

// The scalar RPC envelope is a single, consistent read even when the latest
// batch exceeds PostgREST's row cap. Never replace entries after a partial read.
export async function latestSnapshots<T>(
  db: SupabaseClient,
  stream: Stream,
  since: string,
): Promise<T[]> {
  const { data, error } = await db.rpc('worker_latest_' + stream, { p_since: since });
  if (error) throw new Error(stream + '_snapshots read failed: ' + error.message);
  if (!Array.isArray(data?.rows) || data.count !== data.rows.length ||
      data.count > 500_000 || data.rows.some((r: unknown) =>
        !r || typeof r !== 'object' || !('tournament_id' in r) || !('captured_at' in r))) {
    throw new Error(stream + '_snapshots incomplete response');
  }
  return data.rows;
}
