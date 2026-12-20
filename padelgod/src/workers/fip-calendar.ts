import { parseFipWpEvents } from '../parsers/fip-wp-events.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AxiosInstance } from 'axios';
import { parseFipCalendar, type CalendarEvent } from '../parsers/fip-calendar.js';

interface Deps {
  supabase: SupabaseClient;
  httpClient: AxiosInstance;
}

interface Stored {
  slug: string;
  source: string;
  name: string;
  name_source: string | null;
  starts_at: string | null;
  ends_at: string | null;
  country: string | null;
  level: string | null;
  cover_image_url: string | null;
  source_suppressed: boolean;
  padelapi_id: string | null;
}

// Article thumbnails are only a signal to recheck the official featured media.
// Never persist the shared season art as an event poster.
export function calendarChanges(events: CalendarEvent[], existing: Stored[], today: string) {
  const known = new Map(existing.map(row => [row.slug, row]));
  const inserts = [];
  const updates = [];
  const posters = [];
  const counts = new Map<string, number>();
  for (const { poster } of events) if (poster) counts.set(poster, (counts.get(poster) ?? 0) + 1);
  for (const { poster, ...event } of events) {
    if (event.starts_at < today) continue;
    const row = known.get(event.slug);
    if (!row) {
      inserts.push({ ...event, source: 'fip', fip_id: event.slug, live_source: 'padelgod', last_updated_by: 'padelgod' });
    } else {
      if (row.source !== 'fip' || row.source_suppressed || row.padelapi_id ||
          (row.starts_at && (row.starts_at.slice(0, 10) < today ||
            row.starts_at.slice(0, 4) !== event.starts_at.slice(0, 4)))) continue;
      const patch: Record<string, string> = {};
      if (row.name_source !== 'manual' && row.name !== event.name) patch.name = event.name;
      if (event.country && row.country !== event.country) patch.country = event.country;
      if (row.level !== event.level) patch.level = event.level;
      if (row.starts_at?.slice(0, 10) !== event.starts_at) patch.starts_at = event.starts_at;
      if (row.ends_at?.slice(0, 10) !== event.ends_at) patch.ends_at = event.ends_at;
      if (Object.keys(patch).length) updates.push({ slug: event.slug, patch });
    }
    if (!row?.cover_image_url && poster && counts.get(poster) === 1) posters.push(event.slug);
  }
  return { inserts, updates, posters };
}

// Replay the published calendar independently of the hourly WP modification
// cursor. Never delete or suppress on absence: validation owns quarantines.
export async function syncFipSeason(deps: Deps, year: number, today: string, dryRun = false) {
  const { httpClient, supabase } = deps;
  const response = await httpClient.get(`https://www.padelfip.com/calendar/?events-year=${year}`);
  const events = parseFipCalendar(response.data, year);
  const existing: Stored[] = [];
  for (let i = 0; i < events.length; i += 60) {
    const { data, error } = await supabase.from('tournaments')
      .select('slug,source,name,name_source,starts_at,ends_at,country,level,cover_image_url,source_suppressed,padelapi_id')
      .in('slug', events.slice(i, i + 60).map(e => e.slug));
    if (error) throw new Error(error.message);
    existing.push(...data);
  }
  const { inserts, updates, posters } = calendarChanges(events, existing, today);
  const summary = { year, listed: events.length, newEvents: inserts.length, corrections: updates.length, newPosters: 0 };
  if (dryRun) return summary;
  if (inserts.length) {
    const { error } = await supabase.from('tournaments').upsert(inserts, { onConflict: 'slug', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  for (const { slug, patch } of updates) {
    const update = supabase.from('tournaments').update(patch)
      .eq('source', 'fip').eq('slug', slug).eq('source_suppressed', false).is('padelapi_id', null);
    if (patch.name) update.or('name_source.is.null,name_source.neq.manual');
    const { error } = await update;
    if (error) throw new Error(error.message);
  }
  for (let i = 0; i < posters.length; i += 25) {
    const params = new URLSearchParams({ per_page: '25', slug: posters.slice(i, i + 25).join(','), _embed: 'true' });
    const { data } = await httpClient.get('https://www.padelfip.com/?rest_route=/wp/v2/events&' + params);
    for (const event of parseFipWpEvents(data)) {
      if (!event.featuredMediaUrl?.startsWith('https://www.padelfip.com/wp-content/uploads/') ||
          !posters.includes(event.slug)) continue;
      const { error } = await supabase.from('tournaments').update({ cover_image_url: event.featuredMediaUrl })
        .eq('slug', event.slug).eq('source', 'fip').is('cover_image_url', null);
      if (error) throw new Error(error.message);
      summary.newPosters++;
    }
  }
  return summary;
}

export async function runFipCalendar(deps: Deps) {
  const now = new Date();
  const year = now.getUTCFullYear();
  const today = now.toISOString().slice(0, 10);
  const seasons = [];
  if (year >= 2027) seasons.push(await syncFipSeason(deps, year, today));
  if (now.getUTCMonth() >= 9) seasons.push(await syncFipSeason(deps, year + 1, today));
  return seasons;
}
