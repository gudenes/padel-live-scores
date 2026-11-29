import { describe, it, expect, vi } from 'vitest';
import { summaryHoursToRefresh, runIngestionSummaryWriter } from '../../workers/ingestion-summary-writer.js';
const now = new Date('2026-11-29T16:15:00Z');
describe('ingestion summary refresh', () => {
  it('prioritizes current/previous hours and bounds first-run backfill', () => {
    const hours = summaryHoursToRefresh([], now);
    expect(hours.slice(0,2)).toEqual(['2026-11-29T16:00:00.000Z','2026-11-29T15:00:00.000Z']);
    expect(hours.length).toBeLessThanOrEqual(8);
  });
  it('revisits old pending hours for late completions and reconciles completed hours', () => {
    const rows = [
      {hour:'2026-11-27T12:00:00Z',refreshed_at:'2026-11-27T12:01:00Z',pending:true},
      {hour:'2026-11-26T12:00:00Z',refreshed_at:'2026-11-26T12:01:00Z',pending:false},
    ];
    const hours = summaryHoursToRefresh(rows, now);
    expect(hours).toContain('2026-11-27T12:00:00.000Z');
    expect(hours).toContain('2026-11-26T12:00:00.000Z');
    expect(new Set(hours).size).toBe(hours.length);
  });
  it('continues independent hours after a failed bucket', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({error:{code:'57014'}}).mockResolvedValue({error:null});
    const supabase = { schema:()=>({from:()=>({select:()=>({gte:async()=>({data:[],error:null})})})}), rpc };
    const logger = { warn:vi.fn() };
    const result = await runIngestionSummaryWriter({supabase:supabase as any, logger:logger as any, now:()=>now});
    expect(result.failed).toBe(1);
    expect(result.refreshed).toBeGreaterThan(0);
  });
});
