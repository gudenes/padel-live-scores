import { describe, it, expect, vi } from 'vitest';
import { validateTournamentSource, runTournamentSourceValidation, type ValidationRow } from '../../workers/tournament-source-validation.js';
import { fetchAllFipEventSlugs } from '../../workers/fip-cms-orphan-prune.js';
const now = new Date('2026-11-27T05:00:00Z');
const row: ValidationRow = {
  id: 'denia', slug: 'fip-bronze-denia-2026', source: 'fip', fip_id: 'fip-bronze-denia-2026',
  starts_at: '2026-11-23', ends_at: '2026-11-29', matchscorer_url: null,
  source_suppressed: false, source_validation: null,
};
const missing = () => ({ get: vi.fn().mockRejectedValue({ response: { status: 404 } }) }) as any;
const html = (dates = '23/11/2026 - 29/11/2026', title = 'FIP BRONZE DENIA') =>
  `<link rel="canonical" href="https://www.padelfip.com/events/${row.slug}/"><h1>${title}</h1><span class="event__date">${dates}</span>`;
const client = (body: string) => ({ get: vi.fn().mockResolvedValue({ data: body }) }) as any;
describe('tournament source validation', () => {
  it('requires two confirmed missing observations at least 24h apart', async () => {
    const first = await validateTournamentSource(row, new Set(), missing(), now);
    expect(first.evidence.outcome).toBe('missing');
    expect(first.patch).toEqual({});
    const second = await validateTournamentSource({ ...row, source_validation: first.evidence }, new Set(), missing(), new Date(now.getTime() + 86400000));
    expect(second.patch.source_suppressed).toBe(true);
    const early = await validateTournamentSource({ ...row, source_validation: first.evidence }, new Set(), missing(), now);
    expect(early.patch).toEqual({});
  });
  it('does not suppress on a 403, 500, or CMS/page disagreement', async () => {
    for (const status of [403, 500]) {
      await expect(validateTournamentSource(row, new Set(), { get: vi.fn().mockRejectedValue({response:{status}}) } as any, now)).rejects.toBeDefined();
    }
    await expect(validateTournamentSource(row, new Set([row.slug!]), missing(), now)).rejects.toBeDefined();
  });
  it('restores a validated listing and corrects dates from the event header', async () => {
    const result = await validateTournamentSource({ ...row, source_suppressed: true }, new Set(), client(html('03/12/2026 - 06/12/2026')), now);
    expect(result.patch).toEqual({ source_suppressed: false, starts_at: '2026-12-03T00:00:00Z', ends_at: '2026-12-06T00:00:00Z' });
  });
  it('ignores unrelated dates, malformed dates and canonical redirects', async () => {
    for (const body of [html('31/11/2026 - 32/11/2026'), html().replace('event__date', 'news-date'), html().replace('/events/fip-bronze-denia-2026/', '/events/another-event/')]) {
      expect((await validateTournamentSource(row, new Set(), client(body), now)).patch).toEqual({});
    }
  });
  it('suppresses explicit cancellation but ignores cancellations in related news', async () => {
    expect((await validateTournamentSource(row, new Set(), client(html('', 'FIP BRONZE DENIA CANCELLED')), now)).patch.source_suppressed).toBe(true);
    expect((await validateTournamentSource(row, new Set(), client(html()+'<aside>Other event cancelled</aside>'), now)).patch.source_suppressed).toBe(false);
  });
  it('keeps archives and unsupported sources visible', async () => {
    for (const candidate of [{ ...row, ends_at: '2025-11-29' }, { ...row, source: 'courtbit', fip_id: null }]) {
      const http = missing();
      expect((await validateTournamentSource(candidate, new Set(), http, now)).patch).toEqual({});
      expect(http.get).not.toHaveBeenCalled();
    }
  });
  it('flags differing widget identities without rewriting dates or visibility', async () => {
    const result = await validateTournamentSource({ ...row, matchscorer_url: 'FIP-2026-1234' }, new Set(), client(html()+`const eventYear = "2026"; const eventID = "5678";`), now);
    expect(result.evidence.outcome).toBe('review_widget_mismatch');
    expect(result.patch).toEqual({});
  });
});
describe('complete source snapshots', () => {
  it('rejects partial pagination, repeated pages, malformed data and count mismatches', async () => {
    const page = Array.from({length:100}, (_,i)=>({slug:`event-${i}`}));
    for (const http of [
      {get:vi.fn().mockResolvedValueOnce({data:page}).mockRejectedValue(new Error('timeout'))},
      {get:vi.fn().mockResolvedValue({data:page})},
      {get:vi.fn().mockResolvedValue({data:'blocked'})},
      {get:vi.fn().mockResolvedValue({data:[{slug:'one'}],headers:{'x-wp-totalpages':'1','x-wp-total':'2'}})},
    ]) await expect(fetchAllFipEventSlugs(http as any)).rejects.toBeDefined();
  });
  it('does not access the database after an incomplete or empty snapshot', async () => {
    const supabase = {from:vi.fn()};
    for (const httpClient of [{get:vi.fn().mockRejectedValue(new Error('timeout'))},{get:vi.fn().mockResolvedValue({data:[]})}]) {
      await expect(runTournamentSourceValidation({supabase:supabase as any,httpClient:httpClient as any,dryRun:false,now})).rejects.toBeDefined();
    }
    expect(supabase.from).not.toHaveBeenCalled();
  });
});

describe('validation persistence', () => {
  function setup(rows: ValidationRow[], dryRun: boolean, auditError = false) {
    const writes: Array<{ table: string; value: any }> = [];
    const ranges: number[] = [];
    const supabase = { from(table: string) {
      return {
        select() { return this; }, not() { return this; }, order() { return this; },
        range(offset: number, end: number) { ranges.push(offset); return Promise.resolve({ data: rows.slice(offset, end + 1), error: null }); },
        insert(value: any) { writes.push({ table, value }); return Promise.resolve({ error: auditError ? {message:'unavailable'} : null }); },
        update(value: any) { return { eq: async () => { writes.push({table,value}); return {error:null}; } }; },
      };
    } };
    const httpClient = {get:vi.fn(async (url: string) => {
      if (url.includes('wp-json')) return {data:[{slug:row.slug}]};
      return {data:html('03/12/2026 - 06/12/2026')};
    })};
    return { deps:{supabase:supabase as any,httpClient:httpClient as any,dryRun,now},writes,ranges };
  }
  it('audits the prior state before updating the public row', async () => {
    const s=setup([row],false);
    const result=await runTournamentSourceValidation(s.deps);
    expect(result.corrected).toBe(1);
    expect(s.writes.map(w=>w.table)).toEqual(['tournament_source_audits','tournaments']);
    expect(s.writes[0]!.value.evidence.previous).toEqual(row);
    expect(s.writes[1]!.value.starts_at).toBe('2026-12-03T00:00:00Z');
  });
  it('keeps dry-runs read-only and paginates beyond the first batch', async () => {
    const s=setup(Array.from({length:501},(_,i)=>({...row,id:String(i),ends_at:'2025-11-29'})),true);
    expect((await runTournamentSourceValidation(s.deps)).checked).toBe(501);
    expect(s.ranges).toEqual([0,500]);
    expect(s.writes).toEqual([]);
  });
  it('does not update a row if storing its audit failed', async () => {
    const s=setup([row],false,true);
    await expect(runTournamentSourceValidation(s.deps)).rejects.toThrow('Validation audit');
    expect(s.writes.map(w=>w.table)).toEqual(['tournament_source_audits']);
  });
  it('records individual source outages without changing visibility or dates', async () => {
    const s=setup([row],false);
    s.deps.httpClient.get=vi.fn(async (url: string)=>{
      if(url.includes('wp-json')) return {data:[{slug:row.slug}]};
      throw new Error('timeout');
    });
    expect((await runTournamentSourceValidation(s.deps)).errors).toBe(1);
    expect(s.writes[1]!.value).toEqual({source_validation:{checkedAt:now.toISOString(),outcome:'source_error'}});
  });
});
