import { describe, expect, it } from 'vitest';
import { parseFipCalendar } from '../../parsers/fip-calendar.js';
import { calendarChanges } from '../../workers/fip-calendar.js';

const article = (slug: string, date = '01/02/2027', poster = 'season') => `
  <article><div class="event-title"><a href="https://www.padelfip.com/events/${slug}/">FIP &amp; Club</a></div>
  <div class="date-start-end">From ${date} to 07/02/2027</div>
  <div class="event-location">Siracusa - Italy</div>
  <img class="cover-category-event" src="https://www.padelfip.com/wp-content/uploads/${poster}.png"></article>`;
const calendar = (...cards: string[]) => parseFipCalendar(`<section id="event-data">${cards.join('')}</section>`, 2027);
const first = article('fip-bronze-siracusa');
const second = article('fip-bronze-siracusa-ii-2027');
const stored = {
  ...calendar(first)[0]!, source: 'fip', name_source: null, padelapi_id: null,
  source_suppressed: false, cover_image_url: null,
};
const today = '2026-12-20';

describe('FIP calendar', () => {
  it('keeps separate editions, deduplicates links and accepts yearless slugs', () => {
    const events = calendar(first, second, first);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ name: 'FIP & Club', level: 'fip_bronze', country: 'IT', starts_at: '2027-02-01' });
    const result = calendarChanges(events, [stored], today);
    expect(result.inserts.map(t => t.slug)).toEqual(['fip-bronze-siracusa-ii-2027']);
    expect(result.posters).toEqual([]);
    expect(result.updates).toEqual([]);
  });
  it('never applies the wrong season or a malformed calendar', () => {
    expect(() => calendar(article('fip-silver-test', '01/02/2026'))).toThrow();
    expect(() => calendar(article('fip-silver-test', '31/02/2027'))).toThrow();
    expect(() => calendar()).toThrow();
  });
  it('keeps junior and Beyond events and checks individual posters', () => {
    const events = calendar(article('fip-promises-one-test'), article('fip-beyond-b1-test', undefined, 'new'));
    expect(events.map(t => t.level)).toEqual(['fip_promises', 'fip_beyond']);
    expect(calendarChanges(events, [], today).posters).toEqual(events.map(t => t.slug));
  });
  it('corrects dates while retaining manual names and covers', () => {
    const row = { ...stored, name_source: 'manual', name: 'Manual', cover_image_url: 'ops', ends_at: null };
    expect(calendarChanges(calendar(first), [row], today)).toEqual({
      inserts: [], updates: [{ slug: row.slug, patch: { ends_at: '2027-02-07' } }], posters: [],
    });
  });
  it('does not overwrite suppressed, historical or third-party rows', () => {
    for (const change of [{ source_suppressed: true }, { starts_at: '2025-01-01' }, { padelapi_id: 'p' }, { source: 'ops' }]) {
      expect(calendarChanges(calendar(first), [{ ...stored, ...change }], today)).toEqual({ inserts: [], updates: [], posters: [] });
    }
  });
});
