import { describe, it, expect, vi } from 'vitest';
import { runRawPayloadsPrune } from '../../workers/raw-payloads-prune.js';

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn(async () => {}) }));

function fixture(count: number, codes: string[] = []) {
  let remaining = count;
  const rpc = vi.fn(async (_name: string, args: { p_cutoff: string; p_limit: number }) => {
    const code = codes.shift();
    if (code) return { error: { code }, data: null };
    const data = Math.min(remaining, args.p_limit);
    remaining -= data;
    return { data, error: null };
  });
  const limit = vi.fn(() => ({ data: remaining ? [{ captured_at: '2025-01-01' }] : [], error: null }));
  const lt = vi.fn(() => ({ count: remaining, error: null, order: () => ({ limit }) }));
  const select = vi.fn(() => ({ lt }));
  const supabase = { rpc, schema: () => ({ from: () => ({ select }) }) };
  return { deps: { supabase: supabase as any, dryRun: false }, rpc, select, lt, limit };
}

describe('bounded retention', () => {
  it('resumes across commits with a fixed cutoff and no URL id list', async () => {
    const { deps, rpc } = fixture(601);
    const result = await runRawPayloadsPrune(deps);
    expect(result).toMatchObject({ rowsDeleted: 601, batchesRun: 3, abortedEarly: false });
    expect(rpc).toHaveBeenCalledTimes(4);
    for (const [name,args] of rpc.mock.calls) {
      expect(name).toBe('prune_expired_raw_payloads');
      expect(args).toEqual({ p_cutoff: result.cutoffIso, p_limit: 250 });
    }
  });

  it('never sends a delete in dry-run mode', async () => {
    const { deps, rpc, select, lt } = fixture(15);
    const result = await runRawPayloadsPrune({ ...deps, dryRun: true });
    expect(result).toMatchObject({ candidateCount: 15, rowsDeleted: 0 });
    expect(select).toHaveBeenCalledWith('id', { count:'exact', head:true });
    expect(lt).toHaveBeenCalledWith('captured_at',result.cutoffIso);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses invalid bounds before any RPC', async () => {
    const { deps, rpc } = fixture(1);
    for (const invalid of [{ retentionDays: 13 }, { batchSize: 501 }, { batchSize: 0 }, { maxBatches: -1 }]) {
      await expect(runRawPayloadsPrune({ ...deps, ...invalid })).rejects.toThrow('bounds');
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('reports the backlog without treating an exactly drained batch as incomplete', async () => {
    const { deps } = fixture(500);
    expect(await runRawPayloadsPrune({ ...deps, maxBatches: 1 })).toMatchObject({ rowsDeleted:250, hitMaxBatches:true });
    expect(await runRawPayloadsPrune({ ...deps, maxBatches: 1 })).toMatchObject({ rowsDeleted:250, hitMaxBatches:false });
    expect(await runRawPayloadsPrune(deps)).toMatchObject({ rowsDeleted:0, batchesRun:0 });
  });

  it('reduces pressure after a timeout and stops retrying after three retries', async () => {
    const { deps, rpc } = fixture(120,['57014']);
    expect(await runRawPayloadsPrune(deps)).toMatchObject({ retries:1, rowsDeleted:120 });
    expect(rpc.mock.calls.map(call => call[1].p_limit)).toEqual([250,125,125]);
    const busy = fixture(100,Array(6).fill('57014'));
    expect(await runRawPayloadsPrune(busy.deps)).toMatchObject({ abortedEarly:true, retries:3, rowsDeleted:0 });
    expect(busy.rpc).toHaveBeenCalledTimes(4);
  });

  it.each(['55P03','PGRST202','42501','network'])('stops on %s without falling back to unbounded deletion', async code => {
    const { deps, rpc } = fixture(73,[code]);
    expect(await runRawPayloadsPrune(deps)).toMatchObject({ abortedEarly:true, rowsDeleted:0 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('stops on an invalid reply', async () => {
    const { deps, rpc } = fixture(1);
    rpc.mockResolvedValueOnce({ data:501, error:null });
    expect((await runRawPayloadsPrune(deps)).abortedEarly).toBe(true);
  });

  it('stops at its elapsed budget and checks for remaining rows', async () => {
    const { deps, rpc, limit } = fixture(600);
    const clock = vi.spyOn(Date,'now').mockReturnValueOnce(1000).mockReturnValueOnce(1000).mockReturnValue(2001);
    try {
      expect(await runRawPayloadsPrune({ ...deps, budgetMs:1000 })).toMatchObject({ hitTimeLimit:true, rowsDeleted:250 });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(limit).toHaveBeenCalledWith(1);
    } finally { clock.mockRestore() }
  });
});
