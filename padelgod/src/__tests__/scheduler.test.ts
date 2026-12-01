import { describe, it, expect, vi } from 'vitest';
import { buildSchedule, getWorkerRunner, ALL_WORKERS } from '../scheduler.js';
import { runCoachLinker } from '../workers/coach-linker.js';

vi.mock('../workers/coach-linker.js', () => ({
  runCoachLinker: vi.fn(async () => ({})),
}));

const ALL_ENABLED = {
  enableTournamentDiscovery: true,
  enableWidgetCodeLookup: true,
  enablePlayerRankings: true,
  enablePlayerProfile: true,
  enableEntryListFetcher: true,
  enableDrawFetcher: true,
  enableFipEventPageEnricher: true,
  enableOopFetcher: true,
  enableResultsFetcher: true,
  enableStaticReconciler: true,
  enableMatchStatsFetcher: true,
  enableLivePollerManager: true,
  enableShadowDiffFinalizer: true,
  enableShadowDiffLive: true,
  enableCloseStaleLiveSweeper: true,
  enableRawPayloadsPrune: true,
  rawPayloadsPruneDryRun: false,
  enableLiveOddsUpdater: true,
  enableWebtugaLive: true,
  webtugaLiveDryRun: true,
  enableMarketGenerator: true,
  marketGeneratorDryRun: true,
  enableMarketResolver: true,
  marketResolverDryRun: true,
  enableCoachLinker: true,
  coachLinkerDryRun: true,
};

describe('buildSchedule', () => {
  it('includes all 21 scheduled entries when fully enabled', () => {
    const sched = buildSchedule(ALL_ENABLED);
    const names = sched.map((s) => s.name);
    expect(names).toContain('tournament-discovery');
    expect(names).toContain('widget-code-lookup');
    expect(names).toContain('player-rankings');
    expect(names).toContain('player-profile');
    expect(names).toContain('entry-list-fetcher');
    expect(names).toContain('draw-fetcher');
    expect(names).toContain('fip-event-page-enricher');
    expect(names).toContain('oop-fetcher');
    expect(names).toContain('results-fetcher');
    expect(names).toContain('static-reconciler');
    expect(names).toContain('match-stats-fetcher');
    expect(names).toContain('live-poller-manager');
    expect(names).toContain('shadow-diff-finalizer');
    expect(names).toContain('shadow-diff-live');
    expect(names).toContain('close-stale-live-sweeper');
    expect(names).toContain('raw-payloads-prune');
    expect(names).toContain('live-odds-updater');
    expect(names).toContain('market-generator');
    expect(names).toContain('market-resolver');
  });

  it('schedules close-stale-live-sweeper every 5 minutes', () => {
    const sched = buildSchedule(ALL_ENABLED);
    const entry = sched.find((s) => s.name === 'close-stale-live-sweeper');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('*/5 * * * *');
  });

  it('respects enableCloseStaleLiveSweeper=false', () => {
    const sched = buildSchedule({
      ...ALL_ENABLED,
      enableCloseStaleLiveSweeper: false,
    });
    expect(sched.map((s) => s.name)).not.toContain('close-stale-live-sweeper');
  });

  it('schedules shadow-diff-finalizer twice hourly at :10 and :40', () => {
    const sched = buildSchedule(ALL_ENABLED);
    const entry = sched.find((s) => s.name === 'shadow-diff-finalizer');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('10,40 * * * *');
  });

  it('schedules shadow-diff-live every minute', () => {
    const sched = buildSchedule(ALL_ENABLED);
    const entry = sched.find((s) => s.name === 'shadow-diff-live');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('*/1 * * * *');
  });

  it('respects enableShadowDiff flags false', () => {
    const sched = buildSchedule({
      ...ALL_ENABLED,
      enableShadowDiffFinalizer: false,
      enableShadowDiffLive: false,
    });
    const names = sched.map((s) => s.name);
    expect(names).not.toContain('shadow-diff-finalizer');
    expect(names).not.toContain('shadow-diff-live');
  });

  it('schedules match-stats-fetcher every 5 minutes', () => {
    // Bumped from :25/:55 (twice hourly) to every 5 min so user-visible
    // Premier-tier matches get aggregated stats within ~5 min of every
    // point played, not 30 min after the final point. Combined with the
    // Premier-tier filter + live-mode refetch in the worker, this still
    // costs ~10s of Crionet requests per hour in steady state.
    const sched = buildSchedule(ALL_ENABLED);
    const entry = sched.find((s) => s.name === 'match-stats-fetcher');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('*/5 * * * *');
  });

  it('schedules live-poller-manager every minute', () => {
    const sched = buildSchedule(ALL_ENABLED);
    const entry = sched.find((s) => s.name === 'live-poller-manager');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('*/1 * * * *');
  });

  it('respects enableLivePollerManager=false', () => {
    const sched = buildSchedule({ ...ALL_ENABLED, enableLivePollerManager: false });
    expect(sched.map((s) => s.name)).not.toContain('live-poller-manager');
  });

  it('respects enable flags for static workers', () => {
    const sched = buildSchedule({
      ...ALL_ENABLED,
      enableEntryListFetcher: false,
      enableDrawFetcher: false,
      enableOopFetcher: false,
      enableResultsFetcher: false,
      enableStaticReconciler: false,
    });
    const names = sched.map((s) => s.name);
    expect(names).not.toContain('entry-list-fetcher');
    expect(names).not.toContain('draw-fetcher');
    expect(names).not.toContain('oop-fetcher');
    expect(names).not.toContain('results-fetcher');
    expect(names).not.toContain('static-reconciler');
  });

  it('schedules static-reconciler twice an hour at :05 and :35', () => {
    const sched = buildSchedule(ALL_ENABLED);
    const entry = sched.find((s) => s.name === 'static-reconciler');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('5,35 * * * *');
  });

  it('schedules fip-event-page-enricher hourly at :12', () => {
    const sched = buildSchedule(ALL_ENABLED);
    const entry = sched.find((s) => s.name === 'fip-event-page-enricher');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('12 * * * *');
  });

  it('respects enableFipEventPageEnricher=false', () => {
    const sched = buildSchedule({
      ...ALL_ENABLED,
      enableFipEventPageEnricher: false,
    });
    expect(sched.map((s) => s.name)).not.toContain('fip-event-page-enricher');
  });

  it('registers player-rankings with morning and afternoon recovery schedules', () => {
    const schedule = buildSchedule(ALL_ENABLED as any);
    const entries = schedule.filter(s => s.name === 'player-rankings');
    expect(entries).toHaveLength(3);
    const crons = entries.map(e => e.cron).sort();
    expect(crons).toEqual(['0 14,17 * * 1,2', '0 7 * * 2-6', '0,30 6-12 * * 1']);
  });

  it('omits player-rankings entirely when flag is off', () => {
    const flags = { ...ALL_ENABLED, enablePlayerRankings: false };
    const schedule = buildSchedule(flags as any);
    expect(schedule.filter(s => s.name === 'player-rankings')).toHaveLength(0);
  });

  it('schedules fip-draw-reconciler hourly at :50 when enabled', () => {
    const sched = buildSchedule({ ...ALL_ENABLED, enableFipDrawReconciler: true } as any);
    const entry = sched.find((s) => s.name === 'fip-draw-reconciler');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('50 * * * *');
  });

  it('omits fip-draw-reconciler when flag is off', () => {
    const sched = buildSchedule({ ...ALL_ENABLED, enableFipDrawReconciler: false } as any);
    expect(sched.map((s) => s.name)).not.toContain('fip-draw-reconciler');
  });

  it('schedules live-odds-updater every 20 seconds when enabled', () => {
    const sched = buildSchedule(ALL_ENABLED as any);
    const entry = sched.find((s) => s.name === 'live-odds-updater');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('*/20 * * * * *');
  });

  it('omits live-odds-updater when flag is off', () => {
    const sched = buildSchedule({ ...ALL_ENABLED, enableLiveOddsUpdater: false } as any);
    expect(sched.map((s) => s.name)).not.toContain('live-odds-updater');
  });

  it('includes webtuga-live-fetcher when enabled', () => {
    const sched = buildSchedule(ALL_ENABLED as any);
    expect(sched.map((e) => e.name)).toContain('webtuga-live-fetcher');
  });

  it('excludes webtuga-live-fetcher when disabled', () => {
    const sched = buildSchedule({ ...ALL_ENABLED, enableWebtugaLive: false } as any);
    expect(sched.map((e) => e.name)).not.toContain('webtuga-live-fetcher');
  });

  it('schedules coach-linker hourly at :50 when enabled', () => {
    const sched = buildSchedule({ ...ALL_ENABLED, enableCoachLinker: true, coachLinkerDryRun: true } as any);
    const entry = sched.find((s) => s.name === 'coach-linker');
    expect(entry).toBeDefined();
    expect(entry!.cron).toBe('50 * * * *');
  });

  it('omits coach-linker when flag is off', () => {
    const sched = buildSchedule({ ...ALL_ENABLED, enableCoachLinker: false } as any);
    expect(sched.map((s) => s.name)).not.toContain('coach-linker');
  });

  it('registers a coach-linker admin runner that forces dryRun', async () => {
    expect(ALL_WORKERS).toContain('coach-linker');
    const runner = getWorkerRunner('coach-linker');
    expect(runner).not.toBeNull();
    const deps = { supabase: {}, logger: {} } as any;
    await runner!(deps);
    expect(runCoachLinker).toHaveBeenCalledWith(expect.objectContaining({ dryRun: true }));
  });
});
