import { describe, it, expect, vi } from 'vitest';
import { fetchFipRankingDate } from '../../workers/player-rankings.js';
const now = new Date('2026-12-01T14:00:00Z');
const page = (date: string) => ({ data: `<svg></svg>${date}</span>` });
describe('ranking publication freshness', () => {
  it('revalidates stale HTML and uses a newly published Tuesday ranking', async () => {
    const get = vi.fn().mockResolvedValueOnce(page('23/11/2026')).mockResolvedValueOnce(page('30/11/2026'));
    expect(await fetchFipRankingDate({ get } as any, now)).toBe('2026-11-30');
    expect(get.mock.calls[1]?.[0]).toContain('?ranking_refresh=');
    expect(get.mock.calls[1]?.[1].headers['Cache-Control']).toBe('no-cache');
  });
  it('keeps the previous official week when publication is delayed', async () => {
    const get = vi.fn().mockResolvedValue(page('23/11/2026'));
    expect(await fetchFipRankingDate({ get } as any, now)).toBe('2026-11-23');
    expect(get).toHaveBeenCalledTimes(2);
  });
  it('does not revalidate a current publication', async () => {
    const get = vi.fn().mockResolvedValue(page('30/11/2026'));
    expect(await fetchFipRankingDate({ get } as any, now)).toBe('2026-11-30');
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('retains the valid date when revalidation fails', async () => {
    const get = vi.fn().mockResolvedValueOnce(page('23/11/2026')).mockRejectedValueOnce(new Error('403'));
    expect(await fetchFipRankingDate({ get } as any, now)).toBe('2026-11-23');
  });
  it('rejects future and invalid dates', async () => {
    const get = vi.fn().mockResolvedValueOnce(page('07/12/2026')).mockResolvedValueOnce(page('31/11/2026'));
    expect(await fetchFipRankingDate({ get } as any, now)).toBeNull();
  });
});
