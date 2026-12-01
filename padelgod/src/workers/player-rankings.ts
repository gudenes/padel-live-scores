import type { SupabaseClient } from '@supabase/supabase-js';
import type { AxiosInstance } from 'axios';
import type { Logger } from 'pino';
import * as Sentry from '@sentry/node';
import { runScrapeJob } from '../lib/scrape-job.js';
import { FIP_RANKINGS_VERSION } from '../lib/parser-versions.js';
import { rehostAvatarToSupabase, ensureAvatarsBucket } from '../lib/avatar-rehost.js';
import {
  computePointsMove,
  previousIsoYearWeek,
  resolvePreviousPoints,
  shouldWritePointsMove,
} from '../lib/points-move.js';
import { claimNotificationEvent } from '../lib/notification-events.js';
import { notifyRankingUpdated, type NotifyDeps } from '../lib/notify.js';
import { shouldNotifyNewOfficialWeek } from '../lib/ranking-week.js';

// ── Types ────────────────────────────────────────────────────────────────

export interface PlayerRankingsDeps {
  supabase: SupabaseClient;
  httpClient: AxiosInstance;
  logger?: Logger;
  /** Same pair as fip-oop-writer: fire ranking_updated only when both are set. */
  notify?: NotifyDeps;
  eventsEnabled?: boolean;
}

interface PhaseResult {
  fetched: number;
  updated: number;
  created: number;
}

export interface PlayerRankingsResult {
  official: {
    men: PhaseResult & { rankingDate: string | null };
    women: PhaseResult & { rankingDate: string | null };
  };
  race: {
    men: PhaseResult & { dropoutsCleared: number };
    women: PhaseResult & { dropoutsCleared: number };
  };
  avatars: { rehosted: number; skipped: number; failed: number };
  snapshotsWritten: number;
}

interface FipOfficialPlayer {
  player_id: string;
  name: string;
  surname: string;
  rank: number;
  points: number;
  move: number;
  url: string;
  thumbnail: string;
  country_name: string;
  country_flag: string;
}

interface FipRacePlayer {
  player_id: string;
  name: string;
  surname: string;
  race_rank: number;
  race_points: number;
  race_move: number;
  url: string;
  thumbnail: string;
  country_name: string;
  country_flag: string;
}

// ── Constants ────────────────────────────────────────────────────────────

// FIP blocks /wp-json/ even through the working proxy. WordPress exposes
// the same API through rest_route; retain the Spanish locale and all filters.
const FIP_BASE = 'https://www.padelfip.com/es/?rest_route=/fip/v1';
const FIP_RANKINGS_PAGE = 'https://www.padelfip.com/es/fip-rankings/';
const TOP_DEFAULT = 1000;
const PAGE_SIZE = 500;
const OFFICIAL_WEEK_FALLBACK = 3;
const AVATAR_BATCH = 20;
const RACE_CLEAR_CHUNK = 200;
const SNAPSHOT_IN_CHUNK = 100;
const PROFILE_ATTEMPT_SENTINEL = '1970-01-01T00:00:00Z';

const COUNTRY_3_TO_2: Record<string, string> = {
  ESP: 'ES', ARG: 'AR', BRA: 'BR', POR: 'PT', FRA: 'FR', ITA: 'IT',
  BEL: 'BE', NLD: 'NL', GER: 'DE', GBR: 'GB', DEN: 'DK', SWE: 'SE',
  URU: 'UY', PAR: 'PY', CHI: 'CL', MEX: 'MX', USA: 'US', AUS: 'AU',
  QAT: 'QA', CRC: 'CR', COL: 'CO', PER: 'PE', ECU: 'EC', BOL: 'BO',
  VEN: 'VE', DOM: 'DO', PAN: 'PA', CUB: 'CU', GTM: 'GT', HON: 'HN',
  NIC: 'NI', SLV: 'SV', JAM: 'JM', TTO: 'TT', NZL: 'NZ', JPN: 'JP',
  KOR: 'KR', CHN: 'CN', IND: 'IN', EGY: 'EG', MAR: 'MA', RSA: 'ZA',
  KEN: 'KE', NGR: 'NG', TUN: 'TN', ISR: 'IL', LBN: 'LB', KUW: 'KW',
  BHR: 'BH', UAE: 'AE', KSA: 'SA', FIN: 'FI', NOR: 'NO', POL: 'PL',
  CZE: 'CZ', AUT: 'AT', SUI: 'CH', GRE: 'GR', ROU: 'RO', HUN: 'HU',
  BUL: 'BG', CRO: 'HR', SRB: 'RS', SVK: 'SK', SLO: 'SI', EST: 'EE',
  LAT: 'LV', LTU: 'LT', IRL: 'IE', LUX: 'LU', MON: 'MC', AND: 'AD',
  CYP: 'CY', MLT: 'MT', ISL: 'IS', ALB: 'AL', MKD: 'MK', BIH: 'BA',
  MNE: 'ME',
};

function fipCountryToIso2(code3: string | null | undefined): string | null {
  if (!code3) return null;
  return COUNTRY_3_TO_2[code3.toUpperCase()] ?? code3.slice(0, 2).toUpperCase();
}

// ── Date helpers ─────────────────────────────────────────────────────────

function isoYearWeek(d: Date): { year: number; week: number; mondayIso: string } {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const diff = (date.getTime() - firstThursday.getTime()) / 86400000;
  const week = 1 + Math.round((diff - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - 3);
  return { year: date.getUTCFullYear(), week, mondayIso: monday.toISOString().slice(0, 10) };
}

function currentYearWeek(): { year: number; week: number } {
  const now = new Date();
  const year = now.getFullYear();
  const start = new Date(year, 0, 1);
  const diff = now.getTime() - start.getTime();
  const week = Math.ceil((diff / 86400000 + start.getDay() + 1) / 7);
  return { year, week };
}

function weekToDate(year: number, week: number): string {
  // UTC throughout — avoids local-tz drift on non-UTC dev machines.
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const jan1Day = jan1.getUTCDay();
  const dayOffset = (week - 1) * 7 - jan1Day + 1;
  const monday = new Date(Date.UTC(year, 0, 1 + dayOffset));
  return monday.toISOString().slice(0, 10) + 'T00:00:00Z';
}

// ── Fetch helpers ────────────────────────────────────────────────────────

/**
 * FIP's load-more JSON carries no publish date, and the worker must NOT infer
 * the date from the queried week: on Mondays (FIP's publish day) the API
 * transiently serves the not-yet-final current week while the site still shows
 * the last finalised ranking, so a week-based date overshoots by a week.
 *
 * The authoritative date is rendered only in the rankings page HTML, beside the
 * refresh icon (`</svg>DD/MM/YYYY</span>`). Returns ISO `YYYY-MM-DD`, or null
 * when the page is unreachable / unparseable (callers degrade to the week).
 */
export async function fetchFipRankingDate(httpClient: AxiosInstance, now = new Date()): Promise<string | null> {
  const parse = (data: unknown): string | null => {
    const m = typeof data === 'string'
      ? data.match(/<\/svg>\s*(\d{2})\/(\d{2})\/(\d{4})\s*<\/span>/) : null;
    if (!m) return null;
    const date = `${m[3]}-${m[2]}-${m[1]}`;
    const parsed = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || parsed > now) return null;
    return date;
  };
  let published: string | null = null;
  try { published = parse((await httpClient.get(FIP_RANKINGS_PAGE)).data); } catch { /* revalidate below */ }
  // An old HTML cache must not pin the REST query to last week's rankings.
  // Never promote REST rows to a new week without a published page date.
  if (!published || published < isoYearWeek(now).mondayIso) {
    try {
      const fresh = parse((await httpClient.get(`${FIP_RANKINGS_PAGE}?ranking_refresh=${now.getTime()}`, {
        headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      })).data);
      if (fresh && (!published || fresh > published)) published = fresh;
    } catch { /* retain the last valid publication date */ }
  }
  return published;
}

async function fetchOfficial(
  httpClient: AxiosInstance,
  gender: 'male' | 'female',
  top: number,
  fipDate: string | null,
): Promise<{ players: FipOfficialPlayer[]; rankingDate: string | null }> {
  // Anchor the query to FIP's published date when known, else the calendar week.
  const anchor = fipDate ? isoYearWeek(new Date(fipDate)) : currentYearWeek();
  const year = anchor.year;
  for (let w = anchor.week; w >= anchor.week - OFFICIAL_WEEK_FALLBACK && w >= 1; w--) {
    const all: FipOfficialPlayer[] = [];
    let offset = 0;
    while (all.length < top) {
      const remaining = top - all.length;
      const fetchLimit = Math.min(PAGE_SIZE, remaining);
      const url = `${FIP_BASE}/ranking/load-more/&gender=${gender}&limit=${fetchLimit}&offset=${offset}&category=master&circuit=premierpadel&year=${year}&week=${w}&lang=es`;
      const res = await httpClient.get(url);
      const data: FipOfficialPlayer[] = res.data ?? [];
      if (data.length === 0) break;
      all.push(...data);
      if (data.length < fetchLimit) break;
      offset += data.length;
    }
    if (all.length > 0) {
      // On the published week, stamp FIP's exact date; on a fallback week, use
      // that week's Monday (the published date no longer applies).
      const rankingDate = fipDate && w === anchor.week ? `${fipDate}T00:00:00Z` : weekToDate(year, w);
      return { players: all, rankingDate };
    }
  }
  return { players: [], rankingDate: null };
}

/**
 * Trim FIP race response at the first series boundary. FIP concatenates
 * multiple race series; the boundary is where race_rank halves vs. the
 * running max (guarded by maxSoFar >= 30 to avoid early false positives).
 * See spec section "Race series-trim heuristic" for justification.
 */
function trimRaceAtSeriesBoundary(rows: FipRacePlayer[]): FipRacePlayer[] {
  let maxRank = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    if (maxRank >= 30 && row.race_rank * 2 < maxRank) {
      return rows.slice(0, i);
    }
    if (row.race_rank > maxRank) maxRank = row.race_rank;
  }
  return rows;
}

async function fetchRace(
  httpClient: AxiosInstance,
  gender: 'male' | 'female',
  top: number,
): Promise<FipRacePlayer[]> {
  const all: FipRacePlayer[] = [];
  let offset = 0;
  while (all.length < top) {
    const remaining = top - all.length;
    const fetchLimit = Math.min(PAGE_SIZE, remaining);
    const url = `${FIP_BASE}/player/search&search_type=race&gender=${gender}&limit=${fetchLimit}&offset=${offset}&category=master&circuit=premierpadel&lang=es`;
    const res = await httpClient.get(url);
    const data: FipRacePlayer[] = res.data ?? [];
    if (data.length === 0) break;
    all.push(...data);
    if (data.length < fetchLimit) break;
    offset += data.length;
  }
  return trimRaceAtSeriesBoundary(all);
}

// ── DB helpers ───────────────────────────────────────────────────────────

interface ResolvedPlayer {
  fipId: string;
  playerId: string;
  thumbnail: string;
  outcome: 'updated' | 'created';
}

async function loadPreviousSnapshotPoints(
  supabase: SupabaseClient,
  playerIds: string[],
  type: 'official' | 'race',
  rankingDate: string,
  logger?: Logger,
): Promise<Map<string, number | null>> {
  const map = new Map<string, number | null>();
  if (playerIds.length === 0) return map;
  const yw = isoYearWeek(new Date(rankingDate));
  const prev = previousIsoYearWeek(yw.year, yw.week);
  // Chunk `.in(player_id)` — ~1000 UUIDs in one PostgREST URL exceeds the
  // gateway limit and the lookup fails silently, zeroing points_move.
  for (let i = 0; i < playerIds.length; i += SNAPSHOT_IN_CHUNK) {
    const chunk = playerIds.slice(i, i + SNAPSHOT_IN_CHUNK);
    const { data, error } = await supabase
      .from('player_ranking_snapshots')
      .select('player_id, points')
      .eq('type', type)
      .eq('year', prev.year)
      .eq('week', prev.week)
      .in('player_id', chunk);
    if (error) {
      logger?.warn(
        { err: error.message, type, year: prev.year, week: prev.week, chunk: chunk.length },
        'player-rankings: previous snapshot lookup failed',
      );
      continue;
    }
    for (const row of data ?? []) {
      map.set(row.player_id as string, (row.points as number | null) ?? null);
    }
  }
  return map;
}

/**
 * Guard against the FIP feed renaming a player into somebody else.
 *
 * Incident 2026-09-23: the worker overwrote `players.name` on fip_id
 * P101601 — Andres Fernandez Lancha — with "Pol Hernandez Alvarez", a
 * different real player who has his own row under fip_id P100048. The two
 * appear in the same match (Bnl Italy Major R64) and differ in height and
 * side, so they are demonstrably not the same person. Only the name was
 * wrong: the ranking history on both rows stayed coherent and correct.
 *
 * Matching here is strictly by fip_id and cannot confuse two players, so
 * the bad name came in on the feed row itself. `profile_url` survived
 * intact because that same feed row carried no `url`, which is what made
 * the corruption visible at all.
 *
 * So `profile_url` is the witness. Its padelfip slug is the name we were
 * told this fip_id belongs to, and a feed name sharing ZERO tokens with it
 * is refused rather than written. Sharing one token is enough to pass —
 * legitimate changes (marriage, accent fixes, adding a second surname,
 * short form to full form) all keep at least one.
 *
 * Returns false only when there is a real profile_url to contradict. With
 * no profile_url we have no witness and the feed wins, which is the
 * pre-incident behaviour.
 */
export function shouldAcceptFeedName(
  feedName: string | null | undefined,
  profileUrl: string | null | undefined,
): boolean {
  if (!feedName) return false;
  if (!profileUrl) return true;
  const slug = profileUrl.match(/\/player\/([^/]+)\/?(?:[?#].*)?$/)?.[1];
  if (!slug) return true;
  const norm = (v: string) =>
    v.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').trim();
  const slugTokens = new Set(norm(slug.replace(/-/g, ' ')).split(' ').filter(Boolean));
  const nameTokens = norm(feedName).split(' ').filter(Boolean);
  if (slugTokens.size === 0 || nameTokens.length === 0) return true;
  return nameTokens.some((t) => slugTokens.has(t));
}

async function upsertOfficialPlayers(
  supabase: SupabaseClient,
  rows: FipOfficialPlayer[],
  category: 'men' | 'women',
  rankingDate: string,
  logger?: Logger,
): Promise<ResolvedPlayer[]> {
  const byFipId = new Map<string, FipOfficialPlayer>();
  for (const r of rows) byFipId.set(r.player_id.replace(/^fip-/, ''), r);

  const { data: existing } = await supabase
    .from('players')
    .select('id, fip_id, name, country, category, ranking, points, ranking_move, ranking_date, points_move, profile_url')
    .in('fip_id', Array.from(byFipId.keys()));

  const existingByFipId = new Map<string, any>();
  for (const row of existing ?? []) existingByFipId.set(row.fip_id, row);

  const prevPoints = await loadPreviousSnapshotPoints(
    supabase,
    Array.from(existingByFipId.values()).map((r: { id: string }) => r.id),
    'official',
    rankingDate,
    logger,
  );

  const now = new Date().toISOString();
  const resolved: ResolvedPlayer[] = [];

  for (const [fipId, fipRow] of byFipId.entries()) {
    const fullName = `${fipRow.name} ${fipRow.surname}`.trim();
    const country = fipCountryToIso2(fipRow.country_name);
    const match = existingByFipId.get(fipId);

    if (match) {
      const previous = resolvePreviousPoints({
        snapshotPoints: prevPoints.get(match.id),
        currentPlayerPoints: match.points,
        currentRankingDate: match.ranking_date,
        newRankingDate: rankingDate,
      });
      const computedMove = computePointsMove(fipRow.points, previous);
      const patch: Record<string, unknown> = {
        ranking: fipRow.rank,
        points: fipRow.points,
        ranking_move: fipRow.move,
        ranking_date: rankingDate,
        last_updated_by: 'padelgod',
        updated_at: now,
      };
      if (shouldWritePointsMove({
        computed: computedMove,
        existingMove: match.points_move,
        currentRankingDate: match.ranking_date,
        newRankingDate: rankingDate,
      })) {
        patch.points_move = computedMove;
      }
      if (fullName && fullName !== match.name) {
        if (shouldAcceptFeedName(fullName, match.profile_url)) {
          patch.name = fullName;
        } else {
          logger?.warn(
            { worker: 'player-rankings', fipId, playerId: match.id, currentName: match.name, feedName: fullName, profileUrl: match.profile_url },
            'refused feed name: shares no tokens with the profile_url slug',
          );
        }
      }
      if (country && country !== match.country) patch.country = country;
      if (fipRow.url && fipRow.url !== match.profile_url) patch.profile_url = fipRow.url;

      await supabase.from('players').update(patch).eq('id', match.id);
      resolved.push({ fipId, playerId: match.id, thumbnail: fipRow.thumbnail, outcome: 'updated' });
    } else {
      const insert = {
        fip_id: fipId,
        external_id: fipId,
        name: fullName,
        category,
        country,
        ranking: fipRow.rank,
        points: fipRow.points,
        ranking_move: fipRow.move,
        points_move: null,
        ranking_date: rankingDate,
        profile_url: fipRow.url || null,
        last_updated_by: 'padelgod',
        updated_at: now,
        profile_attempt_at: PROFILE_ATTEMPT_SENTINEL,
      };
      const { data: inserted } = await supabase.from('players').insert(insert).select().single();
      resolved.push({ fipId, playerId: inserted.id, thumbnail: fipRow.thumbnail, outcome: 'created' });
    }
  }

  return resolved;
}

async function upsertRacePlayers(
  supabase: SupabaseClient,
  rows: FipRacePlayer[],
  category: 'men' | 'women',
  rankingDate: string,
  logger?: Logger,
): Promise<ResolvedPlayer[]> {
  const byFipId = new Map<string, FipRacePlayer>();
  for (const r of rows) byFipId.set(r.player_id.replace(/^fip-/, ''), r);

  const { data: existing } = await supabase
    .from('players')
    .select('id, fip_id, name, country, category, race_ranking, race_points, race_move, race_points_move, ranking_date, profile_url')
    .in('fip_id', Array.from(byFipId.keys()));

  const existingByFipId = new Map<string, any>();
  for (const row of existing ?? []) existingByFipId.set(row.fip_id, row);

  const prevPoints = await loadPreviousSnapshotPoints(
    supabase,
    Array.from(existingByFipId.values()).map((r: { id: string }) => r.id),
    'race',
    rankingDate,
    logger,
  );

  const now = new Date().toISOString();
  const resolved: ResolvedPlayer[] = [];

  for (const [fipId, fipRow] of byFipId.entries()) {
    const fullName = `${fipRow.name} ${fipRow.surname}`.trim();
    const country = fipCountryToIso2(fipRow.country_name);
    const match = existingByFipId.get(fipId);

    if (match) {
      const previous = resolvePreviousPoints({
        snapshotPoints: prevPoints.get(match.id),
        currentPlayerPoints: match.race_points,
        currentRankingDate: match.ranking_date,
        newRankingDate: rankingDate,
      });
      const computedMove = computePointsMove(fipRow.race_points, previous);
      const patch: Record<string, unknown> = {
        race_ranking: fipRow.race_rank,
        race_points: fipRow.race_points,
        race_move: fipRow.race_move,
        ranking_date: rankingDate,
        last_updated_by: 'padelgod',
        updated_at: now,
      };
      if (shouldWritePointsMove({
        computed: computedMove,
        existingMove: match.race_points_move,
        currentRankingDate: match.ranking_date,
        newRankingDate: rankingDate,
      })) {
        patch.race_points_move = computedMove;
      }
      if (fullName && fullName !== match.name) {
        if (shouldAcceptFeedName(fullName, match.profile_url)) {
          patch.name = fullName;
        } else {
          logger?.warn(
            { worker: 'player-rankings', fipId, playerId: match.id, currentName: match.name, feedName: fullName, profileUrl: match.profile_url },
            'refused feed name: shares no tokens with the profile_url slug',
          );
        }
      }
      if (country && country !== match.country) patch.country = country;

      await supabase.from('players').update(patch).eq('id', match.id);
      resolved.push({ fipId, playerId: match.id, thumbnail: fipRow.thumbnail, outcome: 'updated' });
    } else {
      const insert = {
        fip_id: fipId,
        external_id: fipId,
        name: fullName,
        category,
        country,
        race_ranking: fipRow.race_rank,
        race_points: fipRow.race_points,
        race_move: fipRow.race_move,
        race_points_move: null,
        ranking_date: rankingDate,
        last_updated_by: 'padelgod',
        updated_at: now,
        profile_attempt_at: PROFILE_ATTEMPT_SENTINEL,
      };
      const { data: inserted } = await supabase.from('players').insert(insert).select().single();
      resolved.push({ fipId, playerId: inserted.id, thumbnail: fipRow.thumbnail, outcome: 'created' });
    }
  }

  return resolved;
}

async function writeOfficialSnapshots(
  supabase: SupabaseClient,
  resolved: ResolvedPlayer[],
  rowsByFipId: Map<string, FipOfficialPlayer>,
  category: 'men' | 'women',
  rankingDate: string,
): Promise<number> {
  const yw = isoYearWeek(new Date(rankingDate));
  const snapshotRows = resolved.map(r => {
    const row = rowsByFipId.get(r.fipId)!;
    return {
      player_id: r.playerId,
      type: 'official' as const,
      gender: category,
      year: yw.year,
      week: yw.week,
      ranking_date: yw.mondayIso,
      ranking: row.rank,
      points: row.points,
      ranking_move: row.move,
      source: 'padelgod-fip' as const,
    };
  });

  if (snapshotRows.length === 0) return 0;
  const { error: upsertErr, count } = await supabase.from('player_ranking_snapshots').upsert(snapshotRows, {
    onConflict: 'player_id,type,year,week',
    ignoreDuplicates: false,
    count: 'exact',
  });
  if (upsertErr || !count) {
    return 0;
  }
  return snapshotRows.length;
}

async function writeRaceSnapshots(
  supabase: SupabaseClient,
  resolved: ResolvedPlayer[],
  rowsByFipId: Map<string, FipRacePlayer>,
  category: 'men' | 'women',
  rankingDate: string,
): Promise<number> {
  const yw = isoYearWeek(new Date(rankingDate));
  const snapshotRows = resolved.map(r => {
    const row = rowsByFipId.get(r.fipId)!;
    return {
      player_id: r.playerId,
      type: 'race' as const,
      gender: category,
      year: yw.year,
      week: yw.week,
      ranking_date: yw.mondayIso,
      ranking: row.race_rank,
      points: row.race_points,
      ranking_move: row.race_move,
      source: 'padelgod-fip' as const,
    };
  });

  if (snapshotRows.length === 0) return 0;
  const { error: upsertErr, count } = await supabase.from('player_ranking_snapshots').upsert(snapshotRows, {
    onConflict: 'player_id,type,year,week',
    ignoreDuplicates: false,
    count: 'exact',
  });
  if (upsertErr || !count) {
    return 0;
  }
  return snapshotRows.length;
}

async function clearRaceDropouts(
  supabase: SupabaseClient,
  category: 'men' | 'women',
  writtenPlayerIds: Set<string>,
): Promise<number> {
  const { data: previouslyRanked } = await supabase
    .from('players')
    .select('id')
    .eq('category', category)
    .not('race_ranking', 'is', null);

  const dropouts = (previouslyRanked ?? [])
    .map((r: any) => r.id as string)
    .filter(id => !writtenPlayerIds.has(id));

  for (let i = 0; i < dropouts.length; i += RACE_CLEAR_CHUNK) {
    const chunk = dropouts.slice(i, i + RACE_CLEAR_CHUNK);
    await supabase
      .from('players')
      .update({ race_ranking: null, race_points: null, race_move: null, race_points_move: null })
      .in('id', chunk);
  }

  return dropouts.length;
}

// ── Phase runners ────────────────────────────────────────────────────────

async function runOfficialPhase(
  deps: PlayerRankingsDeps,
  gender: 'male' | 'female',
  category: 'men' | 'women',
  avatarMap: Map<string, string>,
  fipDate: string | null,
): Promise<PhaseResult & { rankingDate: string | null; snapshotsWritten: number }> {
  let fetched = 0;
  let updated = 0;
  let created = 0;
  let rankingDate: string | null = null;
  let snapshotsWritten = 0;
  const phaseName = `official-${gender}`;

  try {
    await runScrapeJob(
      deps.supabase,
      {
        jobType: 'rankings',
        tournamentId: null,
        targetUrl: `${FIP_BASE}/ranking/load-more/&gender=${gender}`,
        parserVersion: FIP_RANKINGS_VERSION,
        captureBody: false,
      },
      async () => {
        const { players, rankingDate: rd } = await fetchOfficial(deps.httpClient, gender, TOP_DEFAULT, fipDate);
        fetched = players.length;
        rankingDate = rd;

        if (players.length === 0) {
          throw new Error(
            `PARSED_ZERO_ROWS: ${phaseName} returned 0 rows across current week + ${OFFICIAL_WEEK_FALLBACK} fallback weeks`,
          );
        }

        const rowsByFipId = new Map<string, FipOfficialPlayer>();
        for (const r of players) rowsByFipId.set(r.player_id.replace(/^fip-/, ''), r);

        const resolved = await upsertOfficialPlayers(deps.supabase, players, category, rd!, deps.logger);
        updated = resolved.filter(r => r.outcome === 'updated').length;
        created = resolved.filter(r => r.outcome === 'created').length;

        for (const r of resolved) {
          if (r.thumbnail) avatarMap.set(r.playerId, r.thumbnail);
        }

        snapshotsWritten = await writeOfficialSnapshots(
          deps.supabase, resolved, rowsByFipId, category, rd!,
        );

        const yw = isoYearWeek(new Date(rd!));
        deps.logger?.info(
          { phase: phaseName, fetched, rankingDate: rd, year: yw.year, week: yw.week },
          `${phaseName} fetched ${fetched} rows`,
        );

        return { body: '', contentHash: 'sha256:rankings' };
      },
    );
  } catch (err) {
    Sentry.captureException(err, { tags: { worker: 'player-rankings', phase: phaseName } });
    throw err;
  }

  return { fetched, updated, created, rankingDate, snapshotsWritten };
}

async function runRacePhase(
  deps: PlayerRankingsDeps,
  gender: 'male' | 'female',
  category: 'men' | 'women',
  avatarMap: Map<string, string>,
  fipDate: string | null,
): Promise<PhaseResult & { dropoutsCleared: number; snapshotsWritten: number }> {
  let fetched = 0;
  let updated = 0;
  let created = 0;
  let dropoutsCleared = 0;
  let snapshotsWritten = 0;
  const phaseName = `race-${gender}`;

  try {
    await runScrapeJob(
      deps.supabase,
      {
        jobType: 'rankings',
        tournamentId: null,
        targetUrl: `${FIP_BASE}/player/search&search_type=race&gender=${gender}`,
        parserVersion: FIP_RANKINGS_VERSION,
        captureBody: false,
      },
      async () => {
        const players = await fetchRace(deps.httpClient, gender, TOP_DEFAULT);
        fetched = players.length;

        if (players.length === 0) {
          throw new Error(`PARSED_ZERO_ROWS: ${phaseName} returned 0 rows`);
        }

        const rowsByFipId = new Map<string, FipRacePlayer>();
        for (const r of players) rowsByFipId.set(r.player_id.replace(/^fip-/, ''), r);

        // Race shares FIP's weekly publish cadence — date it from the same
        // page date as official so the two tabs stay consistent and the race
        // phase (runs last) doesn't clobber official's date back to "today".
        const raceDate = fipDate ? `${fipDate}T00:00:00Z` : isoYearWeek(new Date()).mondayIso;
        const resolved = await upsertRacePlayers(deps.supabase, players, category, raceDate, deps.logger);
        updated = resolved.filter(r => r.outcome === 'updated').length;
        created = resolved.filter(r => r.outcome === 'created').length;

        for (const r of resolved) {
          if (r.thumbnail) avatarMap.set(r.playerId, r.thumbnail);
        }

        snapshotsWritten = await writeRaceSnapshots(
          deps.supabase, resolved, rowsByFipId, category, raceDate,
        );

        const writtenIds = new Set(resolved.map(r => r.playerId));
        dropoutsCleared = await clearRaceDropouts(deps.supabase, category, writtenIds);

        deps.logger?.info(
          { phase: phaseName, fetched },
          `${phaseName} fetched ${fetched} rows`,
        );

        return { body: '', contentHash: 'sha256:rankings' };
      },
    );
  } catch (err) {
    Sentry.captureException(err, { tags: { worker: 'player-rankings', phase: phaseName } });
    throw err;
  }

  return { fetched, updated, created, dropoutsCleared, snapshotsWritten };
}

// ── Main orchestrator ────────────────────────────────────────────────────

async function latestOfficialYearWeek(
  supabase: SupabaseClient,
): Promise<{ year: number; week: number } | null> {
  const { data, error } = await supabase
    .from('player_ranking_snapshots')
    .select('year, week')
    .eq('type', 'official')
    .order('year', { ascending: false })
    .order('week', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const year = (data as { year: number }).year;
  const week = (data as { week: number }).week;
  if (typeof year !== 'number' || typeof week !== 'number') return null;
  return { year, week };
}

export async function runPlayerRankings(
  deps: PlayerRankingsDeps,
): Promise<PlayerRankingsResult> {
  await ensureAvatarsBucket(deps.supabase);

  // Snapshot the latest official week BEFORE this run writes, so a same-week
  // re-upsert (weekday tick, deploy) does not claim ranking_updated.
  const beforeOfficialWeek = await latestOfficialYearWeek(deps.supabase);

  const avatarMap = new Map<string, string>();

  // FIP's authoritative publish date (one date for all four phases). Fetched
  // once; null falls each phase back to the calendar-week heuristic.
  const fipDate = await fetchFipRankingDate(deps.httpClient);
  deps.logger?.info(
    { fipDate },
    fipDate ? `FIP published ranking date: ${fipDate}` : 'FIP ranking date unavailable — falling back to calendar week',
  );

  if (fipDate && fipDate < isoYearWeek(new Date()).mondayIso) {
    deps.logger?.warn({ fipDate, expectedMonday: isoYearWeek(new Date()).mondayIso },
      'STALE_RANKING_DATE: revalidated FIP page still advertises an older week; awaiting publication');
  }

  const officialMen = await runOfficialPhase(deps, 'male', 'men', avatarMap, fipDate);
  const officialWomen = await runOfficialPhase(deps, 'female', 'women', avatarMap, fipDate);
  const raceMen = await runRacePhase(deps, 'male', 'men', avatarMap, fipDate);
  const raceWomen = await runRacePhase(deps, 'female', 'women', avatarMap, fipDate);

  const snapshotsWritten =
    officialMen.snapshotsWritten +
    officialWomen.snapshotsWritten +
    raceMen.snapshotsWritten +
    raceWomen.snapshotsWritten;

  if (snapshotsWritten === 0) {
    const err = new Error('NO_SNAPSHOTS_WRITTEN: all phases parsed rows but zero snapshots landed');
    Sentry.captureException(err, { tags: { worker: 'player-rankings', phase: 'orchestrator' } });
    throw err;
  }

  // Avatar rehost — post-loop, deduped Map, 20-wide batches
  const avatarEntries = Array.from(avatarMap.entries());
  let rehosted = 0;
  let skipped = 0;
  let failed = 0;
  for (let i = 0; i < avatarEntries.length; i += AVATAR_BATCH) {
    const chunk = avatarEntries.slice(i, i + AVATAR_BATCH);
    const outcomes = await Promise.all(
      chunk.map(([pid, thumb]) => rehostAvatarToSupabase(deps.supabase, pid, thumb)),
    );
    for (const o of outcomes) {
      if (o.status === 'ok') rehosted++;
      else if (o.status.startsWith('skipped')) skipped++;
      else failed++;
    }
  }

  // ranking_updated: only after a NEW official week, and only after avatars
  // rehost so the headline photo is a supabase storage URL. Same-week
  // upserts (deploy, weekday ticks) must not blast.
  const rankingDate = officialMen.rankingDate ?? officialWomen.rankingDate;
  const afterOfficialWeek = rankingDate ? isoYearWeek(new Date(rankingDate)) : null;
  if (
    deps.eventsEnabled &&
    deps.notify &&
    shouldNotifyNewOfficialWeek(beforeOfficialWeek, afterOfficialWeek)
  ) {
    const eventKey = `ranking_updated:${afterOfficialWeek.year}-${String(afterOfficialWeek.week).padStart(2, '0')}`;
    const claimed = await claimNotificationEvent(deps.supabase, eventKey, 'ranking_updated');
    if (claimed) {
      deps.logger?.info({ eventKey }, 'player-rankings: firing ranking_updated');
      notifyRankingUpdated(deps.notify);
    } else {
      deps.logger?.info({ eventKey }, 'player-rankings: ranking_updated already claimed');
    }
  }

  return {
    official: {
      men: { fetched: officialMen.fetched, updated: officialMen.updated, created: officialMen.created, rankingDate: officialMen.rankingDate },
      women: { fetched: officialWomen.fetched, updated: officialWomen.updated, created: officialWomen.created, rankingDate: officialWomen.rankingDate },
    },
    race: {
      men: { fetched: raceMen.fetched, updated: raceMen.updated, created: raceMen.created, dropoutsCleared: raceMen.dropoutsCleared },
      women: { fetched: raceWomen.fetched, updated: raceWomen.updated, created: raceWomen.created, dropoutsCleared: raceWomen.dropoutsCleared },
    },
    avatars: { rehosted, skipped, failed },
    snapshotsWritten,
  };
}
