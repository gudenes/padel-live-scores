import { load } from 'cheerio';
import { fipCountryNameToAlpha2 } from '../lib/country.js';
import { resolveFipLevel } from '../lib/fip-categories.js';

const calendarCountries: Record<string, string> = {
  Azerbaijan: 'AZ', 'Chinese Taipei': 'TW', Colombia: 'CO',
  'Democratic Republic of the Congo': 'CD', 'Guadalupa (France)': 'GP',
  'Hong Kong': 'HK', Iraq: 'IQ', 'Ivory Coast': 'CI', Jordan: 'JO', Kenya: 'KE',
  Kosovo: 'XK', Lebanon: 'LB', Malta: 'MT', Moldova: 'MD', Montenegro: 'ME',
  Oman: 'OM', Pakistan: 'PK', Tanzania: 'TZ', 'United Arab Emirates': 'AE', Wales: 'GB',
};

function isoDate(raw: string) {
  const [day, month, year] = raw.split('/');
  const date = `${year}-${month}-${day}`;
  if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid calendar date: ${raw}`);
  }
  return date;
}

export interface CalendarEvent {
  slug: string;
  name: string;
  starts_at: string;
  ends_at: string;
  level: string;
  country: string | null;
  location: string | null;
  poster: string | null;
}

// Unlike the incremental WP endpoint this lists every edition, including dates,
// distinct tournaments sharing a city, and slugs without a year suffix.
export function parseFipCalendar(html: string, year: number): CalendarEvent[] {
  const $ = load(html);
  const events = new Map<string, CalendarEvent>();
  $('#event-data article').each((_, node) => {
    const card = $(node);
    const link = card.find('.event-title a').first();
    const slug = link.attr('href')?.match(/^(?:https:\/\/www\.padelfip\.com)?\/events\/([a-z0-9-]+)\/?$/)?.[1];
    if (!slug) return;
    const level = resolveFipLevel([], slug);
    const name = link.text().trim().replace(/\s+/g, ' ');
    if (!level || !name || /\bcancell?ed\b/i.test(name)) return;
    const dates = card.find('.date-start-end').text().match(/\d{2}\/\d{2}\/\d{4}/g);
    if (!dates?.[0] || !dates[1]) return;
    const starts_at = isoDate(dates[0]);
    const ends_at = isoDate(dates[1]);
    if (!starts_at.startsWith(year + '-') || ends_at < starts_at) return;
    const parts = card.find('.event-location').text().trim().split(' - ');
    const region = parts.pop()?.trim() ?? '';
    const location = parts.join(' - ').trim();
    const poster = card.find('.cover-category-event').attr('src') ?? '';
    events.set(slug, {
      slug, name, starts_at, ends_at, level,
      country: calendarCountries[region] ?? fipCountryNameToAlpha2(region.replace(/\s/g, '')),
      location: !location || /^tb[ac]$/i.test(location) ? null : location,
      poster: /^https:\/\/www\.padelfip\.com\/wp-content\/uploads\//.test(poster) ? poster : null,
    });
  });
  if (!events.size) throw new Error(`No FIP calendar data for ${year}`);
  return [...events.values()];
}
