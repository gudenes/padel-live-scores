import type { SupabaseClient } from '@supabase/supabase-js';
import type { Logger } from 'pino';
import { setTimeout as sleep } from 'node:timers/promises';

export interface RawPayloadsPruneDeps {
  supabase: SupabaseClient;
  logger?: Logger;
  retentionDays?: number;
  batchSize?: number;
  maxBatches?: number;
  budgetMs?: number;
  dryRun: boolean;
}

export interface RawPayloadsPruneResult {
  cutoffIso: string;
  candidateCount: number;
  rowsDeleted: number;
  batchesRun: number;
  retries: number;
  hitMaxBatches: boolean;
  hitTimeLimit: boolean;
  abortedEarly: boolean;
  dryRun: boolean;
}

// One RPC per commit. A date slice can contain tens of thousands of TOAST
// values, and sending IDs in a URL can exceed PostgREST's request limits.
export async function runRawPayloadsPrune(
  deps: RawPayloadsPruneDeps,
): Promise<RawPayloadsPruneResult> {
  const { supabase, logger, retentionDays = 14, maxBatches = 500, budgetMs = 300_000 } = deps;
  let size = deps.batchSize ?? 250;
  if (![retentionDays, size, maxBatches, budgetMs].every(Number.isSafeInteger) ||
      retentionDays < 14 || size < 1 || size > 500 || maxBatches < 1 || budgetMs < 1) {
    throw new Error('Invalid raw payload retention bounds');
  }
  const start = Date.now();
  const cutoffIso = new Date(start - retentionDays * 86_400_000).toISOString();
  const result: RawPayloadsPruneResult = {
    cutoffIso, candidateCount: 0, rowsDeleted: 0, batchesRun: 0, retries: 0,
    hitMaxBatches: false, hitTimeLimit: false, abortedEarly: false, dryRun: deps.dryRun !== false,
  };

  function failed(reason: string) {
    result.abortedEarly = true;
    logger?.error({ ...result, reason }, 'raw-payloads-prune: incomplete');
    return result;
  }

  if (result.dryRun) {
    const { count, error } = await supabase.schema('padelgod').from('raw_payloads')
      .select('id', { count: 'exact', head: true }).lt('captured_at', cutoffIso);
    if (error || count == null) return failed(error?.code ?? 'count unavailable');
    result.candidateCount = count;
    logger?.info(result, 'raw-payloads-prune: dry run');
    return result;
  }

  while (result.batchesRun < maxBatches) {
    if (Date.now() - start >= budgetMs) {
      result.hitTimeLimit = true;
      break;
    }
    const { data, error } = await supabase.rpc('prune_expired_raw_payloads', {
      p_cutoff: cutoffIso, p_limit: size,
    });
    if (error) {
      // Only a confirmed server cancellation is safe to retry. Unknown
      // outcomes, missing migrations and lock conflicts stop this run.
      if (error.code !== '57014' || result.retries >= 3 || size === 1) return failed(error.code);
      size = Math.max(1, Math.floor(size / 2));
      result.retries++;
      logger?.warn({ size, retries: result.retries }, 'raw-payloads-prune: reducing batch');
      await sleep(250 * result.retries);
      continue;
    }
    if (!Number.isSafeInteger(data) || data < 0 || data > size) return failed('invalid batch response');
    if (data === 0) {
      logger?.info(result, 'raw-payloads-prune: complete');
      return result;
    }
    result.rowsDeleted += data;
    result.batchesRun++;
    if (result.batchesRun < maxBatches) await sleep(100);
  }

  // A full final batch may have drained the queue. Verify without a count
  // scan before raising a backlog alert.
  const { data, error } = await supabase.schema('padelgod').from('raw_payloads')
    .select('captured_at').lt('captured_at', cutoffIso).order('captured_at').limit(1);
  if (error || !Array.isArray(data)) return failed(error?.code ?? 'probe unavailable');
  if (data.length) {
    result.hitMaxBatches = result.batchesRun >= maxBatches;
    logger?.warn({ ...result, oldest: data[0]?.captured_at }, 'raw-payloads-prune: backlog remaining');
  } else {
    logger?.info(result, 'raw-payloads-prune: complete');
  }
  return result;
}
