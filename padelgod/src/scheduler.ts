import { runFipCalendar } from './workers/fip-calendar.js';
import { runIngestionSummaryWriter } from './workers/ingestion-summary-writer.js';
import { runTournamentSourceValidation } from './workers/tournament-source-validation.js';
import { runScheduledWorldCupReconciler } from './workers/world-cup-reconciler.js';
import { runSmartScheduleWriter } from './workers/smart-schedule-writer.js';
import cron, { type ScheduledTask } from 'node-cron';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AxiosInstance } from 'axios';
import type { Logger } from 'pino';
import { runTournamentDiscovery } from './workers/tournament-discovery.js';
import { runFipCmsOrphanPrune } from './workers/fip-cms-orphan-prune.js';
import { runRawPayloadsPrune } from './workers/raw-payloads-prune.js';
import { runWidgetCodeLookup } from './workers/widget-code-lookup.js';
import { runPlayerRankings } from './workers/player-rankings.js';
import { runEntryListFetcher } from './workers/entry-list-fetcher.js';
import { runDrawFetcher } from './workers/draw-fetcher.js';
import { runFipDrawFetcher } from './workers/fip-draw-fetcher.js';
import { runFipDrawPopulator } from './workers/fip-draw-populator.js';
import { runFipEntryListPopulator } from './workers/fip-entry-list-populator.js';
import { runFipOopWriter } from './workers/fip-oop-writer.js';
import { runFipDrawReconciler } from './workers/fip-draw-reconciler.js';
import { runFipResultsWriter } from './workers/fip-results-writer.js';
import { runFipDrawResultsWriter } from './workers/fip-draw-results-writer.js';
import { runScheduleHintsWriter } from './workers/schedule-hints-writer.js';
import { runFipWinnerPropagator } from './workers/fip-winner-propagator.js';
import { runFipDrawLinker } from './workers/fip-draw-linker.js';
import { runOopFetcher } from './workers/oop-fetcher.js';
import { runResultsFetcher } from './workers/results-fetcher.js';
import { runStaticReconciler } from './workers/static-reconciler.js';
import { runMatchStatsFetcher } from './workers/match-stats-fetcher.js';
import { runLivePollerManager } from './workers/live-poller-manager.js';
import { runShadowDiffFinalizer } from './workers/shadow-diff-finalizer.js';
import { runShadowDiffLive } from './workers/shadow-diff-live.js';
import { runShadowDiffOcr } from './workers/shadow-diff-ocr.js';
import { runCloseStaleLiveSweeper } from './workers/close-stale-live-sweeper.js';
import { runFipEventPageEnricher } from './workers/fip-event-page-enricher.js';
import { runPlayerProfileBatch } from './workers/player-profile.js';
import {runPlayReminderDispatch} from './workers/play-reminders.js';
import { runLineupMarketRefresh } from './workers/lineup-market-refresh.js';
import { runModelPredictionSnapshot } from './workers/model-prediction-snapshot.js';
import { runTournamentProjectionSnapshot } from './workers/tournament-projection-snapshot.js';
import { runPredictionScorer } from './workers/prediction-scorer.js';
import { runLiveOddsUpdater } from './workers/live-odds-updater.js';
import { runPuntuateLiveFetcher } from './workers/puntuate-live-fetcher.js';
import { runCourtbitLiveFetcher } from './workers/courtbit-live-fetcher.js';
import { runPplLiveFetcher } from './workers/ppl-live-fetcher.js';
import { runWebtugaLiveFetcher } from './workers/webtuga-live-fetcher.js';
import { runPadeldevLiveFetcher } from './workers/padeldev-live-fetcher.js';
import { runTournamentStartNotifier } from './workers/tournament-start-notifier.js';
import { runProjectionReadyNotifier } from './workers/projection-ready-notifier.js';
import { runCoachLinker } from './workers/coach-linker.js';
import { runMarketGenerator } from './workers/market-generator.js';
import { runMarketResolver } from './workers/market-resolver.js';

export interface ScheduleEntry {
  name: string;
  cron: string;
  run: (deps: SchedulerDeps) => Promise<unknown>;
}

export interface SchedulerFlags {
  enableTournamentDiscovery: boolean;
  enableFipEventPageEnricher: boolean;
  enableWidgetCodeLookup: boolean;
  enablePlayerRankings: boolean;
  enablePlayerProfile: boolean;
  enableEntryListFetcher: boolean;
  enableDrawFetcher: boolean;
  enableFipDrawFetcher: boolean;
  enableFipDrawPopulator: boolean;
  /** When true (default), the populator logs proposed writes but makes
   *  no DB changes. Flip to false in Railway once dry-run output is
   *  reviewed and we're ready for real writes. */
  fipDrawPopulatorDryRun: boolean;
  /** Comma-separated tournament UUIDs. Empty → no filter (process
   *  all eligible). See FIP_DRAW_POPULATOR_ONLY_TOURNAMENTS env var. */
  fipDrawPopulatorOnlyTournaments: string;
  /** Comma-separated `tournaments.level` values. Tournaments at any
   *  of these levels are skipped before the per-tournament loop runs.
   *  Composes with the allowlist (allowlist applied first). Empty →
   *  no level exclusion. See FIP_DRAW_POPULATOR_EXCLUDE_LEVELS env var. */
  fipDrawPopulatorExcludeLevels: string;
  enableFipEntryListPopulator: boolean;
  /** Same dry-run semantics as the populator flag. Independent. */
  fipEntryListPopulatorDryRun: boolean;
  enableFipOopWriter: boolean;
  /** Same dry-run semantics as the populator flag. Independent. */
  fipOopWriterDryRun: boolean;
  enableFipDrawReconciler: boolean;
  /** Same dry-run semantics as the populator flag. Independent. */
  fipDrawReconcilerDryRun: boolean;
  enableFipResultsWriter: boolean;
  /** Same dry-run semantics as the populator flag. Independent. */
  fipResultsWriterDryRun: boolean;
  enableFipDrawResultsWriter: boolean;
  /** Same dry-run semantics as the populator flag. Independent. */
  fipDrawResultsWriterDryRun: boolean;
  fipDrawResultsWriterTournamentIds?: Set<string>;
  enableFipWinnerPropagator: boolean;
  /** Same dry-run semantics. Independent. */
  fipWinnerPropagatorDryRun: boolean;
  enableFipDrawLinker: boolean;
  fipDrawLinkerDryRun: boolean;
  enableOopFetcher: boolean;
  enableResultsFetcher: boolean;
  enableStaticReconciler: boolean;
  enableMatchStatsFetcher: boolean;
  enableLivePollerManager: boolean;
  enableShadowDiffFinalizer: boolean;
  enableShadowDiffLive: boolean;
  enableShadowDiffOcr: boolean;
  enableCloseStaleLiveSweeper: boolean;
  enableTournamentSourceValidation?: boolean;
  tournamentSourceValidationDryRun?: boolean;
  enableFipCmsOrphanPrune: boolean;
  /** Same dry-run semantics as the other FIP workers. Defaults to true
   *  for safety; flip in Railway once the first run's dry-run output
   *  is reviewed. */
  fipCmsOrphanPruneDryRun: boolean;
  enableRawPayloadsPrune: boolean;
  /** Same dry-run semantics as the other prune workers. Defaults to true
   *  for safety; flip in Railway once the first run's dry-run output
   *  is reviewed. */
  rawPayloadsPruneDryRun: boolean;
  enableSmartScheduleWriter?: boolean;
  smartScheduleWriterDryRun?: boolean;
  enableScheduleHintsWriter: boolean;
  /** Same dry-run semantics as the populator flag. Independent. */
  scheduleHintsWriterDryRun: boolean;
  /** Default 90. Override via env to tune the "running over" threshold. */
  scheduleHintsExpectedDurationMin: number;
  enableModelPredictionSnapshot: boolean;
  /** When true, the model-prediction-snapshot worker computes everything
   *  but skips DB writes. Same dry-run pattern as fipDrawPopulator. */
  modelPredictionSnapshotDryRun: boolean;
  enableTournamentProjectionSnapshot: boolean;
  /** When true, the tournament-projection-snapshot worker computes everything
   *  but skips DB writes. Same dry-run pattern as modelPredictionSnapshot. */
  tournamentProjectionSnapshotDryRun: boolean;
  enableMarketGenerator: boolean;
  marketGeneratorDryRun: boolean;
  enableMarketResolver: boolean;
  enablePlayReminders?: boolean;
  marketResolverDryRun: boolean;
  /** prediction-scorer is append-only with `ON CONFLICT DO NOTHING`, so a
   *  single enable-flag is sufficient — no dry-run needed. */
  enablePredictionScorer: boolean;
  /** live-odds-updater — ~20s in-play odds worker. Append-only snapshot +
   *  upsert on match_live_odds; no dry-run needed. Default OFF. */
  enableLiveOddsUpdater: boolean;
  /** webtuga-live-fetcher — ~15s FIP live point-by-point from the ad-hoc
   *  webtuga tracker. Off by default; dry-run gated. */
  enablePuntuateLive?: boolean;
  puntuateLiveDryRun?: boolean;
  enableCourtbitLive?: boolean;
  courtbitLiveDryRun?: boolean;
  enablePplLive?: boolean;
  pplLiveDryRun?: boolean;
  enableWebtugaLive: boolean;
  /** Set WEBTUGA_LIVE_DRY_RUN=false in Railway to enable live DB writes.
   *  Defaults to true so the first deploy is always read-only. */
  webtugaLiveDryRun: boolean;
  /** padeldev-live-fetcher — ~15s FIP live point-by-point from the padeldev
   *  feed behind FIP's `Live Score` tab. Seeded per-tournament via an
   *  entity_external_ids `source='padeldev_live'` row. Off by default;
   *  dry-run gated. */
  enablePadeldevLive: boolean;
  /** Set PADELDEV_LIVE_DRY_RUN=false in Railway to enable live DB writes.
   *  Defaults to true so the first deploy is always read-only. */
  padeldevLiveDryRun: boolean;
  /** tournament-start-notifier — fires `tournament_starting` once per
   *  tournament when its `starts_at` passes. Atomic claim on
   *  `starting_notified_at`; no dry-run needed. Default OFF. */
  enableTournamentStartNotifier: boolean;
  /** projection-ready-notifier — fires `projection_ready` once per
   *  (tournament, category) when projection pairs land. Atomic claim on
   *  `projection_ready_notifications`; no dry-run needed. Default OFF. */
  enableProjectionReadyNotifier: boolean;
  /** coach-linker — hourly :50, after player-profile (:30). Default OFF. */
  enableCoachLinker: boolean;
  coachLinkerDryRun: boolean;
}

export interface SchedulerDeps {
  supabase: SupabaseClient;
  httpClient: AxiosInstance;
  logger: Logger;
  /**
   * Optional web-push notify configuration. Forwarded by getWorkerRunner to
   * `runLivePollerManager` only. Populated in `index.ts` from the env:
   *   - `NOTIFY_BASE_URL` (e.g. `https://padelnachos.com`)
   *   - `CRON_SECRET` (same value as the Vercel side)
   * If either env var is missing, `notify` stays `undefined` and the push
   * hook inside `dualWriteShadowToPublic` silently no-ops.
   */
  notify?: import('./lib/notify.js').NotifyDeps;
  /**
   * Free event-notification senders master switch (premium notifications
   * Plan 2B). When false (default), the event-sender workers
   * (fip-oop-writer's match_scheduled, plus Tasks 5-7) skip their notify
   * dispatch entirely — the whole feature ships dark. Populated in
   * index.ts from `ENABLE_EVENT_NOTIFICATIONS`. Paired with `notify`:
   * a sender fires only when BOTH `eventsEnabled` is true AND `notify`
   * is configured (NOTIFY_BASE_URL + CRON_SECRET present).
   */
  eventsEnabled: boolean;
  groupScheduledNotifications?: boolean;
  /**
   * Dry-run flag for the fip-draw-linker worker. When true (default),
   * the worker proposes and logs linkages without writing to
   * entity_external_ids. Threaded via deps (not an option to
   * runFipDrawLinker directly) because the scheduler dispatches workers
   * via the uniform `getWorkerRunner(name)(deps)` signature — this
   * keeps that signature unchanged.
   */
  fipDrawLinkerDryRun?: boolean;
}

export type WorkerName =
  | 'fip-calendar'
  | 'tournament-discovery'
  | 'fip-event-page-enricher'
  | 'widget-code-lookup'
  | 'player-rankings'
  | 'player-profile'
  | 'entry-list-fetcher'
  | 'draw-fetcher'
  | 'fip-draw-fetcher'
  | 'fip-draw-linker'
  | 'fip-draw-populator'
  | 'fip-entry-list-populator'
  | 'fip-oop-writer'
  | 'fip-draw-reconciler'
  | 'fip-results-writer'
  | 'fip-draw-results-writer'
  | 'fip-winner-propagator'
  | 'oop-fetcher'
  | 'results-fetcher'
  | 'static-reconciler'
  | 'world-cup-reconciler'
  | 'match-stats-fetcher'
  | 'live-poller-manager'
  | 'shadow-diff-finalizer'
  | 'shadow-diff-live'
  | 'shadow-diff-ocr'
  | 'tournament-source-validation'
  | 'close-stale-live-sweeper'
  | 'fip-cms-orphan-prune'
  | 'raw-payloads-prune'
  | 'schedule-hints-writer'
  | 'play-reminders'
  | 'lineup-market-refresh'
  | 'model-prediction-snapshot'
  | 'tournament-projection-snapshot'
  | 'prediction-scorer'
  | 'live-odds-updater'
  | 'puntuate-live-fetcher'
  | 'courtbit-live-fetcher'
  | 'ppl-live-fetcher'
  | 'webtuga-live-fetcher'
  | 'padeldev-live-fetcher'
  | 'tournament-start-notifier'
  | 'projection-ready-notifier'
  | 'coach-linker'
  | 'market-generator'
  | 'market-resolver';

export type WorkerRunner = (deps: SchedulerDeps) => Promise<unknown>;

export const ALL_WORKERS: WorkerName[] = [
  'tournament-source-validation',
  'fip-calendar',
  'tournament-discovery',
  'fip-event-page-enricher',
  'widget-code-lookup',
  'player-rankings',
  'player-profile',
  'entry-list-fetcher',
  'draw-fetcher',
  'fip-draw-fetcher',
  'fip-draw-linker',
  'fip-draw-populator',
  'fip-entry-list-populator',
  'fip-oop-writer',
  'fip-draw-reconciler',
  'fip-results-writer',
  'fip-draw-results-writer',
  'fip-winner-propagator',
  'oop-fetcher',
  'results-fetcher',
  'static-reconciler',
  'world-cup-reconciler',
  'match-stats-fetcher',
  'live-poller-manager',
  'shadow-diff-finalizer',
  'shadow-diff-live',
  'shadow-diff-ocr',
  'close-stale-live-sweeper',
  'fip-cms-orphan-prune',
  'raw-payloads-prune',
  'schedule-hints-writer',
  'play-reminders',
  'lineup-market-refresh',
  'model-prediction-snapshot',
  'tournament-projection-snapshot',
  'prediction-scorer',
  'live-odds-updater',
  'puntuate-live-fetcher',
  'courtbit-live-fetcher',
  'ppl-live-fetcher',
  'webtuga-live-fetcher',
  'padeldev-live-fetcher',
  'tournament-start-notifier',
  'projection-ready-notifier',
  'coach-linker',
  'market-generator',
  'market-resolver',
];

export function getWorkerRunner(name: string): WorkerRunner | null {
  switch (name) {
    case 'tournament-source-validation': return (deps) => runTournamentSourceValidation({ ...deps, dryRun: true });
    case 'fip-calendar': return runFipCalendar;
    case 'tournament-discovery':     return (deps) => runTournamentDiscovery(deps);
    case 'fip-event-page-enricher':  return (deps) => runFipEventPageEnricher(deps);
    case 'widget-code-lookup':       return (deps) => runWidgetCodeLookup(deps);
    case 'player-rankings':      return (deps) => runPlayerRankings({
      supabase: deps.supabase,
      httpClient: deps.httpClient,
      logger: deps.logger,
      notify: deps.notify,
      eventsEnabled: deps.eventsEnabled,
    });
    case 'player-profile':       return async (deps) => {
      const tournamentResult = await runPlayerProfileBatch(
        { supabase: deps.supabase, httpClient: deps.httpClient },
        { mode: 'tournament', limit: 40, retryAfterDays: 30, throttleMs: 750 },
      );
      deps.logger.info(
        { worker: 'player-profile', phase: 'tournament', ...tournamentResult },
        `tournament batch attempted=${tournamentResult.attempted} ok=${tournamentResult.succeeded} fail=${tournamentResult.failed}`,
      );

      // Top up with ranked-fallback if we had spare quota.
      const spare = 40 - tournamentResult.attempted;
      if (spare > 0) {
        const fallbackResult = await runPlayerProfileBatch(
          { supabase: deps.supabase, httpClient: deps.httpClient },
          { mode: 'ranked', limit: spare, retryAfterDays: 30, throttleMs: 750 },
        );
        deps.logger.info(
          { worker: 'player-profile', phase: 'ranked-fallback', ...fallbackResult },
          `ranked-fallback attempted=${fallbackResult.attempted} ok=${fallbackResult.succeeded} fail=${fallbackResult.failed}`,
        );
        return { tournament: tournamentResult, fallback: fallbackResult };
      }

      return { tournament: tournamentResult };
    };
    case 'entry-list-fetcher':   return (deps) => runEntryListFetcher(deps);
    case 'draw-fetcher':         return (deps) => runDrawFetcher(deps);
    case 'fip-draw-fetcher':     return (deps) => runFipDrawFetcher(deps);
    case 'fip-draw-populator':   return (deps) => runFipDrawPopulator({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin triggers via /admin/run-worker default to dry-run-SAFE.
      // The scheduled cron entry in buildSchedule() threads in the
      // actual env-flag value via a closure override. See the
      // 'fip-draw-populator' branch of buildSchedule below.
      dryRun: true,
      notify: deps.notify,
      eventsEnabled: deps.eventsEnabled,
    });
    case 'fip-entry-list-populator': return (deps) => runFipEntryListPopulator({
      supabase: deps.supabase,
      logger: deps.logger,
      // Same admin-trigger dry-run-SAFE default. Scheduled cron entry
      // threads the real env flag via closure (see buildSchedule below).
      dryRun: true,
      notify: deps.notify,
      eventsEnabled: deps.eventsEnabled,
    });
    case 'fip-oop-writer':       return (deps) => runFipOopWriter({
      supabase: deps.supabase,
      logger: deps.logger,
      // Same admin-trigger dry-run-SAFE default as populator. Scheduled
      // cron entry threads the real env flag via closure.
      dryRun: true,
      notify: deps.notify,
      eventsEnabled: deps.eventsEnabled,
      groupScheduledNotifications: deps.groupScheduledNotifications,
    });
    case 'fip-draw-reconciler':  return (deps) => runFipDrawReconciler({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger dry-run-SAFE default. Scheduled cron threads the
      // real env flag via closure.
      dryRun: true,
    });
    case 'fip-results-writer':   return (deps) => runFipResultsWriter({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger dry-run-SAFE default. Scheduled cron threads the
      // real env flag via closure (buildSchedule below).
      dryRun: true,
      notify: deps.notify,
      eventsEnabled: deps.eventsEnabled,
    });
    case 'fip-draw-results-writer': return (deps) => runFipDrawResultsWriter({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger dry-run-SAFE default. Scheduled cron threads the
      // real env flag via closure (buildSchedule below).
      dryRun: true,
    });
    case 'fip-winner-propagator': return (deps) => runFipWinnerPropagator({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger dry-run-SAFE default. Scheduled cron threads the
      // real env flag via closure.
      dryRun: true,
    });
    case 'fip-draw-linker':      return (deps) => runFipDrawLinker(
      { supabase: deps.supabase, logger: deps.logger },
      { dryRun: deps.fipDrawLinkerDryRun ?? true },
    );
    case 'oop-fetcher':          return (deps) => runOopFetcher(deps);
    case 'results-fetcher':      return (deps) => runResultsFetcher(deps);
    case 'world-cup-reconciler': return (deps) => runScheduledWorldCupReconciler({ supabase: deps.supabase, dryRun: true });
    case 'static-reconciler':    return (deps) => runStaticReconciler({ supabase: deps.supabase, logger: deps.logger });
    case 'match-stats-fetcher':  return (deps) => runMatchStatsFetcher(deps);
    case 'live-poller-manager':  return (deps) => runLivePollerManager({
      supabase: deps.supabase,
      httpClient: deps.httpClient,
      logger: deps.logger,
      notify: deps.notify,
    });
    case 'shadow-diff-finalizer': return (deps) => runShadowDiffFinalizer({ supabase: deps.supabase, logger: deps.logger });
    case 'shadow-diff-live':      return (deps) => runShadowDiffLive({ supabase: deps.supabase, logger: deps.logger });
    case 'shadow-diff-ocr':       return (deps) => runShadowDiffOcr({ supabase: deps.supabase, logger: deps.logger });
    case 'close-stale-live-sweeper': return (deps) => runCloseStaleLiveSweeper({ supabase: deps.supabase, logger: deps.logger });
    case 'fip-cms-orphan-prune':     return (deps) => runFipCmsOrphanPrune({
      supabase: deps.supabase,
      httpClient: deps.httpClient,
      logger: deps.logger,
      // Admin-trigger dry-run-SAFE default. Scheduled cron threads the
      // real env flag via closure (see buildSchedule below).
      dryRun: true,
    });
    case 'raw-payloads-prune':       return (deps) => runRawPayloadsPrune({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger dry-run-SAFE default. Scheduled cron threads the
      // real env flag via closure (see buildSchedule below).
      dryRun: true,
    });
    case 'schedule-hints-writer':   return (deps) => runScheduleHintsWriter({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger always dry-run-safe. Scheduled cron threads the real
      // env flag via closure (see buildSchedule below).
      dryRun: true,
      expectedDurationMinutes: 90, // matches env default
    });
    case 'play-reminders': return (deps) => runPlayReminderDispatch({notify:deps.notify,dryRun:true});
    case 'lineup-market-refresh': return (deps) => runLineupMarketRefresh({...deps,dryRun:true,generateMarkets:false,generatorDryRun:true});
    case 'model-prediction-snapshot': return (deps) => runModelPredictionSnapshot({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger always dry-run-safe. Scheduled cron threads the real
      // env flag via closure (see buildSchedule below).
      dryRun: true,
    });
    case 'tournament-projection-snapshot': return (deps) => runTournamentProjectionSnapshot({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger always dry-run-safe. Scheduled cron threads the real
      // env flag via closure (see buildSchedule below).
      dryRun: true,
    });
    case 'prediction-scorer':
      return async (d) =>
        runPredictionScorer({
          supabase: d.supabase,
          logger: d.logger,
        });
    case 'live-odds-updater':
      return (deps) => runLiveOddsUpdater(deps);
    case 'puntuate-live-fetcher':
      return (deps) => runPuntuateLiveFetcher(deps, { dryRun: true });
    case 'courtbit-live-fetcher':
      return (deps) => runCourtbitLiveFetcher(deps, { dryRun: true });
    case 'ppl-live-fetcher':
      return (deps) => runPplLiveFetcher(deps, { dryRun: true });
    case 'webtuga-live-fetcher':
      return (deps) => runWebtugaLiveFetcher(deps, { dryRun: true });
    case 'padeldev-live-fetcher':
      return (deps) => runPadeldevLiveFetcher(deps, { dryRun: true });
    case 'tournament-start-notifier':
      return (deps) => runTournamentStartNotifier({
        supabase: deps.supabase,
        logger: deps.logger,
        notify: deps.notify,
      });
    case 'coach-linker': return (deps) => runCoachLinker({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger is always dry-run-safe; the cron threads the real flag.
      dryRun: true,
    });
    case 'projection-ready-notifier':
      return (deps) => runProjectionReadyNotifier({
        supabase: deps.supabase,
        logger: deps.logger,
        notify: deps.notify,
      });
    case 'market-generator': return (deps) => runMarketGenerator({
      supabase: deps.supabase,
      logger: deps.logger,
      // Admin-trigger is always dry-run-safe; the cron threads the real flag.
      dryRun: true,
    });
    case 'market-resolver': return (deps) => runMarketResolver({
      supabase: deps.supabase,
      logger: deps.logger,
      dryRun: true,
    });
    default: return null;
  }
}

/**
 * Parse the `FIP_DRAW_POPULATOR_ONLY_TOURNAMENTS` env string into a
 * UUID set. Empty/whitespace input → undefined (no filter). Invalid
 * entries are silently dropped (operator sees the resulting set size
 * in the worker's log output at startup and can self-correct).
 */
function parseTournamentAllowlist(raw: string): Set<string> | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ids = trimmed
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0 && UUID_RE.test(s));
  return ids.length > 0 ? new Set(ids) : undefined;
}

/**
 * Parse the `FIP_DRAW_POPULATOR_EXCLUDE_LEVELS` env string into a set
 * of `tournaments.level` strings. Empty/whitespace input → undefined
 * (no exclusion). Levels are normalised to lowercase to match the
 * `level` column convention (e.g. "p1", "fip_silver"). Validation is
 * permissive: anything non-empty after trim is accepted, since the
 * level vocabulary is defined upstream and may evolve. The worker's
 * skip counter surfaces any typos at runtime.
 */
function parseExcludeLevels(raw: string): Set<string> | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  const levels = trimmed
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0);
  return levels.length > 0 ? new Set(levels) : undefined;
}

export function buildSchedule(flags: SchedulerFlags): ScheduleEntry[] {
  const entries: ScheduleEntry[] = [];
  if (flags.enableTournamentDiscovery) {
    entries.push({ name: 'fip-calendar', cron: '25 5,17 * * *', run: runFipCalendar });
    entries.push({
      name: 'tournament-discovery',
      cron: '0 * * * *', // hourly at :00
      run: getWorkerRunner('tournament-discovery')!,
    });
  }
  if (flags.enableFipEventPageEnricher) {
    entries.push({
      name: 'fip-event-page-enricher',
      // Hourly at :12 — runs after tournament-discovery (:00) so it sees
      // freshly-discovered rows in the same cycle. Chosen to avoid overlap
      // with the cluster of FIP-specific writers (:35, :42, :46, :47, :52, :57).
      cron: '12 * * * *',
      run: getWorkerRunner('fip-event-page-enricher')!,
    });
  }
  if (flags.enableWidgetCodeLookup) {
    entries.push({
      name: 'widget-code-lookup',
      cron: '15 * * * *', // hourly at :15
      run: getWorkerRunner('widget-code-lookup')!,
    });
  }
  if (flags.enablePlayerRankings) {
    // Monday: every 30 min from 06:00 to 12:00 UTC. FIP publishes new
    // rankings on Mondays; idempotent UPSERT makes early-morning runs
    // free no-ops until they catch the publish.
    entries.push({
      name: 'player-rankings',
      cron: '0,30 6-12 * * 1',
      run: getWorkerRunner('player-rankings')!,
    });
    // Tue–Sat: daily 07:00 UTC. Keeps player profile/avatar data fresh
    // and recovers from any single failed Monday run.
    entries.push({
      name: 'player-rankings',
      cron: '0 7 * * 2-6',
      run: getWorkerRunner('player-rankings')!,
    });
    // Afternoon recovery after delayed publication or a stale morning cache.
    entries.push({
      name: 'player-rankings',
      cron: '0 14,17 * * 1,2', // Mon/Tue 15:00 and 18:00 Madrid in winter
      run: getWorkerRunner('player-rankings')!,
    });
  }
  if (flags.enablePlayerProfile) {
    entries.push({
      name: 'player-profile',
      cron: '30 * * * *', // hourly at :30 — caller decides which players to refresh
      run: getWorkerRunner('player-profile')!,
    });
  }
  if (flags.enableEntryListFetcher) {
    entries.push({
      name: 'entry-list-fetcher',
      cron: '45 * * * *', // hourly at :45
      run: getWorkerRunner('entry-list-fetcher')!,
    });
  }
  if (flags.enableDrawFetcher) {
    entries.push({
      name: 'draw-fetcher',
      cron: '20 */2 * * *', // every 2 hours at :20
      run: getWorkerRunner('draw-fetcher')!,
    });
  }
  if (flags.enableFipDrawFetcher) {
    entries.push({
      name: 'fip-draw-fetcher',
      // Hourly at :35 — slots between oop-fetcher (:50) and static-reconciler
      // (:05/:35). FIP nonces are short-lived, so we re-fetch the event page
      // on every run; hourly gives us low-latency pickup of newly-seeded
      // brackets without hammering padelfip.com.
      cron: '35 * * * *',
      run: getWorkerRunner('fip-draw-fetcher')!,
    });
  }
  if (flags.enableFipDrawLinker) {
    entries.push({
      name: 'fip-draw-linker',
      // Hourly at :42 — ~7 min after fip-draw-fetcher (:35) so the latest
      // snapshots have landed. Reads only, no external HTTP — all DB queries
      // to our own Supabase. No need to worry about rate limits.
      cron: '42 * * * *',
      run: getWorkerRunner('fip-draw-linker')!,
    });
  }
  if (flags.enableFipEntryListPopulator) {
    entries.push({
      name: 'fip-entry-list-populator',
      // Hourly at :46 — sequenced AFTER entry-list-fetcher (:45, which
      // writes padelgod.entry_list_snapshots) and BEFORE
      // fip-draw-populator (:47, which reads public.players to resolve
      // fip_id → player.id during draw position writes). One-minute
      // gap is comfortably enough — entry-list-fetcher's slowest
      // observed run is ~25s.
      cron: '46 * * * *',
      run: async (deps) => {
        return runFipEntryListPopulator({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.fipEntryListPopulatorDryRun,
          notify: deps.notify,
          eventsEnabled: deps.eventsEnabled,
        });
      },
    });
  }
  if (flags.enableFipDrawPopulator) {
    entries.push({
      name: 'fip-draw-populator',
      // Hourly at :47 — sequenced AFTER fip-draw-fetcher (:35, writes
      // draw_snapshots) AND entry-list-fetcher (:45, writes the
      // name→fip_id map the populator needs). Running at :47 means the
      // populator always sees the fresh snapshots from the current hour.
      cron: '47 * * * *',
      run: async (deps) => {
        // Override the default admin-trigger dry-run with the env-flag
        // value for scheduled runs — this is the only path that can
        // flip dry-run off.
        const allowlist = parseTournamentAllowlist(
          flags.fipDrawPopulatorOnlyTournaments,
        );
        const excludeLevels = parseExcludeLevels(
          flags.fipDrawPopulatorExcludeLevels,
        );
        const result = await runFipDrawPopulator({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.fipDrawPopulatorDryRun,
          onlyTournamentIds: allowlist,
          excludeLevels,
          notify: deps.notify,
          eventsEnabled: deps.eventsEnabled,
        });
        // The :47 schedule writer can finish before this import creates its rows.
        // Fill their schedules before declaring the import complete; retain the
        // independent writer cadence as a retry path if this step fails.
        if (flags.enableFipOopWriter && !flags.fipDrawPopulatorDryRun) {
          await runFipOopWriter({
            supabase: deps.supabase,
            logger: deps.logger,
            dryRun: flags.fipOopWriterDryRun,
            notify: deps.notify,
            eventsEnabled: deps.eventsEnabled,
          });
        }
        return result;
      },
    });
  }
  if (flags.enableFipOopWriter) {
    entries.push({
      name: 'fip-oop-writer',
      // Every 15 min at :02/:17/:32/:47 — sequenced 2 min AFTER
      // oop-fetcher (:00/:15/:30/:45) so the snapshots are fresh.
      // DB-only worker; no upstream contention.
      cron: '2,17,32,47 * * * *',
      run: async (deps) => {
        return runFipOopWriter({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.fipOopWriterDryRun,
          notify: deps.notify,
          eventsEnabled: deps.eventsEnabled,
          groupScheduledNotifications: deps.groupScheduledNotifications,
        });
      },
    });
  }
  if (flags.enableFipDrawReconciler) {
    entries.push({
      name: 'fip-draw-reconciler',
      // Hourly at :50 — sequenced ≥15 min AFTER fip-draw-populator
      // (:47, writes/updates public.matches from latest draw_snapshot).
      // Reads the same draw_snapshot rows the populator just consumed
      // and applies a full-sync patch when the populator's NULL-only
      // UPDATE rule left stale teams/seeds/round/status behind.
      // DB-only worker; no upstream contention.
      cron: '50 * * * *',
      run: async (deps) => {
        return runFipDrawReconciler({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.fipDrawReconcilerDryRun,
        });
      },
    });
  }
  if (flags.enableFipResultsWriter) {
    entries.push({
      name: 'fip-results-writer',
      // Every 5 min at :02/:07/:12/... — sequenced 2 min AFTER
      // results-fetcher (:00/:05/:10/...) so the snapshots are fresh.
      // DB-only worker; no upstream contention.
      cron: '2-57/5 * * * *',
      run: async (deps) => {
        return runFipResultsWriter({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.fipResultsWriterDryRun,
          notify: deps.notify,
          eventsEnabled: deps.eventsEnabled,
        });
      },
    });
  }
  if (flags.enableFipDrawResultsWriter) {
    entries.push({
      name: 'fip-draw-results-writer',
      // Hourly at :40 — runs 5 min after fip-draw-fetcher (:35) so
      // draw_snapshots from the current hour have landed. No upstream
      // contention with fip-results-writer (every 5 min from :02): the
      // terminal-status guard ensures whoever flipped a match first
      // wins, the other becomes a no-op. Hourly is the right cadence
      // here — fip-draw-fetcher itself only runs hourly.
      cron: '40 * * * *',
      run: async (deps) => {
        return runFipDrawResultsWriter({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.fipDrawResultsWriterDryRun,
          onlyTournamentIds: flags.fipDrawResultsWriterTournamentIds,
        });
      },
    });
  }
  if (flags.enableFipWinnerPropagator) {
    entries.push({
      name: 'fip-winner-propagator',
      // Hourly at :02 — the FIRST slot of each hour, right after any
      // late-arriving results from the previous hour. Clean window
      // before reconciler at :05 so there's no contention on
      // public.matches writes. Pure DB-to-DB, fast (<1s per
      // tournament), so running every hour even when most rounds have
      // already been propagated is fine.
      cron: '2 * * * *',
      run: async (deps) => {
        return runFipWinnerPropagator({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.fipWinnerPropagatorDryRun,
        });
      },
    });
  }
  if (flags.enableOopFetcher) {
    entries.push({
      name: 'oop-fetcher',
      cron: '*/15 * * * *', // every 15 min at :00/:15/:30/:45
      run: getWorkerRunner('oop-fetcher')!,
    });
  }
  if (flags.enableResultsFetcher) {
    entries.push({
      name: 'results-fetcher',
      cron: '*/5 * * * *', // every 5 min
      run: getWorkerRunner('results-fetcher')!,
    });
  }
  if (flags.enableStaticReconciler) {
    entries.push({
      name: 'world-cup-reconciler',
      cron: '*/5 * * * *',
      run: (deps) => runScheduledWorldCupReconciler({ supabase: deps.supabase, dryRun: false }),
    });
    entries.push({
      name: 'static-reconciler',
      cron: '5,35 * * * *', // twice hourly at :05 and :35 — consumes snapshots from fetchers
      run: getWorkerRunner('static-reconciler')!,
    });
  }
  if (flags.enableMatchStatsFetcher) {
    entries.push({
      name: 'match-stats-fetcher',
      // Every 5 min. The worker now serves both "live during the match"
      // (refetches every tick so the match-detail page tracks reality)
      // AND "post-finish polish" (one extra fetch after finished_at to
      // lock in the truly-final aggregates). At Premier-tier volumes,
      // steady-state load is ≤10 Crionet POSTs per cron tick — most
      // ticks do near-zero work because nothing changed.
      cron: '*/5 * * * *',
      run: getWorkerRunner('match-stats-fetcher')!,
    });
  }
  if (flags.enableLivePollerManager) {
    entries.push({
      name: 'live-poller-manager',
      // Every minute. The manager is fast (one RPC + diff against in-memory
      // map) — the actual long-running work is inside LivePollerLoop instances,
      // which are long-lived setInterval chains in-process, not controlled by
      // node-cron. This cron entry is just the manager's lifecycle check.
      cron: '*/1 * * * *',
      run: getWorkerRunner('live-poller-manager')!,
    });
  }
  if (flags.enableShadowDiffFinalizer) {
    entries.push({
      name: 'shadow-diff-finalizer',
      // Twice hourly, interleaved with static-reconciler (:05, :35) so divergence
      // rows land shortly after each reconciler tick flips matches to 'finished'.
      cron: '10,40 * * * *',
      run: getWorkerRunner('shadow-diff-finalizer')!,
    });
  }
  if (flags.enableShadowDiffLive) {
    entries.push({
      name: 'shadow-diff-live',
      cron: '*/1 * * * *', // every minute, snapshots per-live-match latency
      run: getWorkerRunner('shadow-diff-live')!,
    });
  }
  if (flags.enableShadowDiffOcr) {
    entries.push({
      name: 'shadow-diff-ocr',
      // Every 5 min at :3/:8/:13/... — offset from results-fetcher (:00/:05/...)
      // and match-stats-fetcher (:00/:05/...) so it reads freshly-written sets.
      // DB-only worker; reads padelgod.ocr_snapshots, writes padelgod.ocr_diff_events.
      cron: '3-58/5 * * * *',
      run: getWorkerRunner('shadow-diff-ocr')!,
    });
  }
  if (flags.enableCloseStaleLiveSweeper) {
    entries.push({
      name: 'close-stale-live-sweeper',
      // Every 5 minutes. Closes matches stuck at live/ended when the live-poller
      // can't (Crionet never emits terminal status; Railway restarts wipe in-memory
      // state). Reads from our own DB — no external calls, safe to run frequently.
      cron: '*/5 * * * *',
      run: getWorkerRunner('close-stale-live-sweeper')!,
    });
  }
  if (flags.enableTournamentSourceValidation) {
    entries.push({name: 'tournament-source-validation', cron: '45 4 * * *', run: (deps) => runTournamentSourceValidation({...deps, dryRun: flags.tournamentSourceValidationDryRun ?? false})});
  }
  if (flags.enableFipCmsOrphanPrune) {
    entries.push({
      name: 'fip-cms-orphan-prune',
      // Daily at 04:15 UTC (off-hours, well outside any tournament-day
      // workload). Stamps + sweeps orphan FIP rows; idempotent. One
      // FIP WP /events round-trip per run, ~2 paginated requests.
      cron: '15 4 * * *',
      run: async (deps) => {
        return runFipCmsOrphanPrune({
          supabase: deps.supabase,
          httpClient: deps.httpClient,
          logger: deps.logger,
          dryRun: flags.fipCmsOrphanPruneDryRun,
        });
      },
    });
  }
  if (flags.enableRawPayloadsPrune) {
    entries.push({
      name: 'raw-payloads-prune',
      // Daily at 03:00 UTC (off-hours). Batched DELETE of raw_payloads
      // rows older than the retention window; DB-only, no external calls.
      cron: '0 3 * * *',
      run: async (deps) => {
        const result = await runRawPayloadsPrune({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.rawPayloadsPruneDryRun,
        });
        if (result.abortedEarly) throw new Error('Raw payload retention failed, see worker log');
        return result;
      },
    });
  }
  entries.push({ name: 'ingestion-summary-writer', cron: '* * * * *', run: (deps) => runIngestionSummaryWriter(deps) });
  if (flags.enableSmartScheduleWriter) {
    entries.push({
      name: 'smart-schedule-writer',
      cron: '* * * * *',
      run: (deps) => runSmartScheduleWriter({ supabase: deps.supabase, logger: deps.logger, dryRun: flags.smartScheduleWriterDryRun ?? true }),
    });
  }
  if (flags.enableScheduleHintsWriter) {
    entries.push({
      name: 'schedule-hints-writer',
      // Every 2 minutes — worst-case staleness for a late hint to appear or
      // clear after the underlying match status changes. DB-only; no external
      // HTTP calls, so the cadence is safe.
      cron: '*/2 * * * *',
      run: async (deps) => {
        return runScheduleHintsWriter({
          supabase: deps.supabase,
          logger: deps.logger,
          dryRun: flags.scheduleHintsWriterDryRun,
          expectedDurationMinutes: flags.scheduleHintsExpectedDurationMin,
        });
      },
    });
  }
  if(flags.enablePlayReminders)entries.push({name:'play-reminders',cron:'*/5 * * * *',run:d=>runPlayReminderDispatch({notify:d.notify})});
  if (flags.enableModelPredictionSnapshot) {
    entries.push({name:'lineup-market-refresh',cron:'*/5 * * * *',run:(d)=>runLineupMarketRefresh({
      supabase:d.supabase,logger:d.logger,dryRun:flags.modelPredictionSnapshotDryRun,
      generateMarkets:flags.enableMarketGenerator,generatorDryRun:flags.marketGeneratorDryRun,
    })});
    entries.push({
      name: 'model-prediction-snapshot',
      cron: '25 * * * *', // hourly at :25
      run: async (d) =>
        runModelPredictionSnapshot({
          supabase: d.supabase,
          logger: d.logger,
          dryRun: flags.modelPredictionSnapshotDryRun,
        }),
    });
  }
  if (flags.enableTournamentProjectionSnapshot) {
    entries.push({
      name: 'tournament-projection-snapshot',
      cron: '35 * * * *', // hourly at :35, offset from model-prediction-snapshot (:25)
      run: async (d) =>
        runTournamentProjectionSnapshot({
          supabase: d.supabase,
          logger: d.logger,
          dryRun: flags.tournamentProjectionSnapshotDryRun,
        }),
    });
  }
  if (flags.enableMarketGenerator) {
    entries.push({
      name: 'market-generator',
      // :21 — deliberately NOT :25, which model-prediction-snapshot already
      // owns (see the worker above, whose comment routes around it too).
      // :21 is also clear of */5, 2-57/5, 3-58/5 and the resolver below.
      cron: '21 * * * *',
      run: async (d) =>
        runMarketGenerator({
          supabase: d.supabase,
          logger: d.logger,
          dryRun: flags.marketGeneratorDryRun,
        }),
    });
  }
  if (flags.enableMarketResolver) {
    entries.push({
      name: 'market-resolver',
      // Recovery for missed result events and non-match resolvers.
      cron: '* * * * *',
      run: async (d) =>
        runMarketResolver({
          supabase: d.supabase,
          logger: d.logger,
          dryRun: flags.marketResolverDryRun,
        }),
    });
  }
  if (flags.enablePredictionScorer) {
    entries.push({
      name: 'prediction-scorer',
      // Every 10 minutes, offset from the model-prediction-snapshot worker
      // (:25). Append-only via `ON CONFLICT DO NOTHING`, so no dry-run flag.
      cron: '3,13,23,33,43,53 * * * *',
      run: async (d) =>
        runPredictionScorer({
          supabase: d.supabase,
          logger: d.logger,
        }),
    });
  }
  if (flags.enableLiveOddsUpdater) {
    entries.push({
      name: 'live-odds-updater',
      // Every 20 seconds — tight enough to keep displayed odds ~1 point behind
      // reality without hammering Supabase. node-cron uses 6-field syntax when
      // a seconds field is present; the leading `*/20` fires at 0, 20, 40 s
      // of every minute.
      cron: '*/20 * * * * *',
      run: getWorkerRunner('live-odds-updater')!,
    });
  }
  if (flags.enablePuntuateLive) {
    entries.push({
      name: 'puntuate-live-fetcher',
      cron: '*/30 * * * * *',
      run: async (deps) => runPuntuateLiveFetcher(deps, { dryRun: flags.puntuateLiveDryRun ?? true }),
    });
  }
  if (flags.enableCourtbitLive) {
    entries.push({
      name: 'courtbit-live-fetcher', cron: '*/5 * * * * *',
      run: (deps) => runCourtbitLiveFetcher(deps, { dryRun: flags.courtbitLiveDryRun ?? true }),
    });
  }
  if (flags.enablePplLive) {
    entries.push({ name: 'ppl-live-fetcher', cron: '*/3 * * * * *',
      run: (deps) => runPplLiveFetcher(deps, { dryRun: flags.pplLiveDryRun ?? true }) });
  }
  if (flags.enableWebtugaLive) {
    entries.push({
      name: 'webtuga-live-fetcher',
      // Every 15 seconds. node-cron uses 6-field syntax when a seconds field is
      // present; `*/15` fires at 0, 15, 30, 45 s of every minute.
      cron: '*/15 * * * * *',
      run: async (deps) => runWebtugaLiveFetcher(deps, { dryRun: flags.webtugaLiveDryRun }),
    });
  }
  if (flags.enablePadeldevLive) {
    entries.push({
      name: 'padeldev-live-fetcher',
      // Every 15 seconds (node-cron 6-field syntax).
      //
      // Cost per tick = 1 tournament-feed fetch + 1 per-match fetch for every
      // in-progress match. The `lastupdate` guard is checked AFTER the match
      // fetch, so it saves the diff and the DB writes — NOT the HTTP request.
      // Measured in prod: ~43% of ticks on a live match are `unchanged`.
      cron: '*/15 * * * * *',
      run: async (deps) => runPadeldevLiveFetcher(deps, { dryRun: flags.padeldevLiveDryRun }),
    });
  }
  if (flags.enableTournamentStartNotifier) {
    entries.push({
      name: 'tournament-start-notifier',
      // Hourly at :20 — avoids tournament-discovery (:00) so freshly
      // discovered tournaments whose start time has passed get picked up
      // a few minutes later. DB-only read + atomic claim, fire-and-forget
      // notify; hourly is plenty given the 24h selection window.
      cron: '20 * * * *',
      run: getWorkerRunner('tournament-start-notifier')!,
    });
  }
  if (flags.enableProjectionReadyNotifier) {
    entries.push({
      name: 'projection-ready-notifier',
      // Hourly at :20 — trails the hourly tournament-projection-snapshot
      // (which runs at :00) so newly computed projection pairs are always
      // in place before this notifier claims them. DB-only read + atomic
      // claim; hourly is plenty for a projection_ready fan-out.
      cron: '20 * * * *',
      run: getWorkerRunner('projection-ready-notifier')!,
    });
  }
  if (flags.enableCoachLinker) {
    entries.push({
      name: 'coach-linker',
      // :50 — trails player-profile (:30) so fresh coach lists are linked the
      // same hour. DB-only; no HTTP. Shares :50 with fip-draw-reconciler
      // (also DB-only, different tables).
      cron: '50 * * * *',
      run: async (d) => runCoachLinker({ supabase: d.supabase, logger: d.logger, dryRun: flags.coachLinkerDryRun }),
    });
  }
  return entries;
}

export function startScheduler(
  schedule: ScheduleEntry[],
  deps: SchedulerDeps
): ScheduledTask[] {
  return schedule.map((entry) => {
    deps.logger.info({ worker: entry.name, cron: entry.cron }, 'Registering scheduled worker');
    return cron.schedule(entry.cron, async () => {
      const childLogger = deps.logger.child({ worker: entry.name });
      try {
        const startedAt = Date.now();
        const result = await entry.run({ ...deps, logger: childLogger });
        childLogger.info({ result, durationMs: Date.now() - startedAt }, 'Worker completed');
      } catch (err) {
        childLogger.error({ err }, 'Worker threw');
      }
    });
  });
}

export function stopScheduler(tasks: ScheduledTask[]): void {
  for (const t of tasks) t.stop();
}
