import { randomUUID } from 'node:crypto';
import * as cheerio from 'cheerio';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AxiosInstance } from 'axios';
import type { Logger } from 'pino';
import { fetchAllFipEventSlugs } from './fip-cms-orphan-prune.js';
import { parseCanonicalEventSlug, parseEventDates, parseMatchscorerIds } from '../parsers/fip-event-page-detail.js';
import { parseCrionetTournamentLive } from '../parsers/crionet-tournamentlive.js';

interface Validation {
  checkedAt: string;
  outcome: string;
  firstMissingAt?: string;
  sourceUrl?: string;
  startsAt?: string;
  endsAt?: string;
}
export interface ValidationRow {
  id: string;
  slug: string | null;
  source: string | null;
  fip_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  matchscorer_url: string | null;
  source_suppressed: boolean;
  source_validation: Validation | null;
}
interface Deps {
  supabase: SupabaseClient;
  httpClient: AxiosInstance;
  logger?: Logger;
  dryRun: boolean;
  now?: Date;
}
const DAY = 86_400_000;
function validDate(value: string | null): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export async function validateTournamentSource(
  row: ValidationRow, slugs: Set<string>, http: AxiosInstance, now: Date,
): Promise<{ evidence: Validation; patch: Record<string, unknown> }> {
  const evidence: Validation = { checkedAt: now.toISOString(), outcome: 'review_no_source' };
  const patch: Record<string, unknown> = {};
  const historical = !!row.ends_at && row.ends_at.slice(0, 10) < now.toISOString().slice(0, 10);
  const code = row.matchscorer_url;
  if (row.source !== 'fip' && !row.fip_id && !code?.startsWith('FIP-')) {
    evidence.outcome = 'review_unsupported_source';
    return { evidence, patch };
  }
  // Live evidence can corroborate a missing FIP listing. An empty widget is
  // never proof of cancellation (nighttime, rain delays, pre-event setup).
  async function hasCrionetActivity(): Promise<boolean> {
    if (!code || !/^FIP-\d{4}-[A-Za-z0-9]+$/.test(code)) return false;
    const url = `https://widget.matchscorerlive.com/screen/tournamentlive/${code}`;
    const response = await http.get(url);
    return typeof response.data === 'string' && parseCrionetTournamentLive(response.data).matches.length > 0;
  }
  if (!row.slug) {
    if (await hasCrionetActivity()) {
      evidence.outcome = 'verified_crionet';
      patch.source_suppressed = false;
    }
    return { evidence, patch };
  }
  if (!/^[a-z0-9-]+$/i.test(row.slug)) return { evidence, patch };
  evidence.sourceUrl = `https://www.padelfip.com/events/${row.slug}/`;
  // Archives stay accessible even when FIP retires their event pages.
  if (historical && !row.source_suppressed) {
    evidence.outcome = slugs.has(row.slug) ? 'verified_archive' : 'review_archive_missing';
    return { evidence, patch };
  }
  let html: string;
  try {
    const response = await http.get(evidence.sourceUrl);
    if (typeof response.data !== 'string') throw new Error('Invalid FIP page');
    html = response.data;
  } catch (error) {
    const status = (error as { response?: { status?: number } }).response?.status;
    if (![404, 410].includes(status ?? 0) || slugs.has(row.slug)) throw error;
    if (await hasCrionetActivity()) {
      evidence.outcome = 'review_fip_missing_crionet_active';
      return { evidence, patch };
    }
    const previous = row.source_validation;
    evidence.firstMissingAt = previous?.outcome === 'missing' || previous?.outcome === 'suppressed_missing'
      ? previous.firstMissingAt ?? now.toISOString() : now.toISOString();
    const confirmed = now.getTime() - Date.parse(evidence.firstMissingAt) >= DAY;
    evidence.outcome = confirmed ? 'suppressed_missing' : 'missing';
    if (confirmed && !historical) patch.source_suppressed = true;
    return { evidence, patch };
  }
  if (parseCanonicalEventSlug(html) !== row.slug) {
    evidence.outcome = 'review_canonical_mismatch';
    return { evidence, patch };
  }
  const $ = cheerio.load(html);
  // Restrict cancellation detection to event headings, never related stories.
  if (/\b(cancelled|canceled|cancelado|annullato)\b/i.test($('h1').text())) {
    evidence.outcome = 'suppressed_cancelled';
    patch.source_suppressed = true;
    return { evidence, patch };
  }
  const dates = parseEventDates($('.event__date').text());
  if (!validDate(dates.startsAt) || !validDate(dates.endsAt) || dates.endsAt < dates.startsAt) {
    evidence.outcome = 'review_dates_unavailable';
    return { evidence, patch };
  }
  const sourceCode = parseMatchscorerIds(html)?.code;
  if (code && sourceCode && code !== sourceCode) {
    evidence.outcome = 'review_widget_mismatch';
    return { evidence, patch };
  }
  evidence.outcome = 'verified';
  evidence.startsAt = dates.startsAt;
  evidence.endsAt = dates.endsAt;
  patch.source_suppressed = false;
  if (row.starts_at?.slice(0, 10) !== dates.startsAt) patch.starts_at = `${dates.startsAt}T00:00:00Z`;
  if (row.ends_at?.slice(0, 10) !== dates.endsAt) patch.ends_at = `${dates.endsAt}T00:00:00Z`;
  return { evidence, patch };
}

export async function runTournamentSourceValidation(deps: Deps) {
  const now = deps.now ?? new Date();
  const runId = randomUUID();
  // Finish the full source snapshot BEFORE any writes; an outage fails the run.
  const slugs = await fetchAllFipEventSlugs(deps.httpClient);
  if (!slugs.size) throw new Error('Empty FIP snapshot; validation aborted');
  const rows: ValidationRow[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await deps.supabase.from('tournaments')
      .select('id,slug,source,fip_id,starts_at,ends_at,matchscorer_url,source_suppressed,source_validation')
      .not('level', 'is', null).order('id').range(offset, offset + 499);
    if (error) throw new Error(`Tournament scan: ${error.message}`);
    rows.push(...(data ?? []) as ValidationRow[]);
    if ((data ?? []).length < 500) break;
  }
  const result = { runId, checked: 0, suppressed: 0, corrected: 0, errors: 0, review: 0, dryRun: deps.dryRun };
  for (const row of rows) {
    let validation: Awaited<ReturnType<typeof validateTournamentSource>>;
    try {
      validation = await validateTournamentSource(row, slugs, deps.httpClient, now);
    } catch {
      // Record uncertainty without changing public visibility or dates.
      validation = { evidence: { checkedAt: now.toISOString(), outcome: 'source_error' }, patch: {} };
      result.errors++;
    }
    const { evidence, patch } = validation;
    result.checked++;
    if (evidence.outcome.startsWith('review')) result.review++;
    if (patch.source_suppressed === true) result.suppressed++;
    if (patch.starts_at || patch.ends_at) result.corrected++;
    deps.logger?.info({ tournamentId: row.id, evidence, patch, dryRun: deps.dryRun }, 'tournament source validation');
    if (deps.dryRun) continue;
    const audit = await deps.supabase.from('tournament_source_audits').insert({
      run_id: runId, tournament_id: row.id, checked_at: now.toISOString(),
      evidence: { ...evidence, previous: row, proposedPatch: patch },
    });
    if (audit.error) throw new Error(`Validation audit: ${audit.error.message}`);
    const update = await deps.supabase.from('tournaments')
      .update({ ...patch, source_validation: evidence }).eq('id', row.id);
    if (update.error) throw new Error(`Validation update: ${update.error.message}`);
  }
  deps.logger?.info(result, 'tournament source validation complete');
  return result;
}
