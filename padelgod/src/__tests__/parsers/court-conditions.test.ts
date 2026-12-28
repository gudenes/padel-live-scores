import { describe, expect, it } from 'vitest';
import { courtCondition, fipEventSlugFromUrl, parseCourtConditions } from '../../lib/court-conditions.js';
import { parseOverviewFields } from '../../parsers/fip-event-page-detail.js';

describe('FIP court conditions', () => {
  it.each([
    ['<span class="overview__title">Court conditions</span><p class="overview__text">Indoor</p>', 'indoor'],
    ['<p>COURT MANUFACTURER: A<br />VENUE TYPE : OUTDOOR<br/>BALL: B</p>', 'outdoor'],
    ['<p><b>VENUE TYPE</b><br /> INDOOR<br />Nº Courts: 4</p>', 'indoor'],
    ['<p>General info:</p><p>Court conditions:&nbsp;Covered / Indoor<br/>Outside game: No</p>', 'covered / indoor'],
    ['<p>Type of Room: 1 King Bed</p><p>Court conditions: Outdoor</p><p>Outside game: NO</p>', 'outdoor'],
    ['<p>Court conditions: CC: outdoor – SC: indoor</p>', 'cc: outdoor – sc: indoor'],
    ['<p>Number of Match Courts: 7 (Indoor)<br>Number of Practice Courts: 4 (OUTDOOR)</p>', '7 (indoor)'],
    ['<p>Number of Match Courts: 3 Indoor + 1 Outdoor<br>Court conditions: Indoor</p>', null],
    ['<p>Venue type: Indoor</p><p>Court conditions: outdoor</p>', null],
    ['<p>Court conditions:</p><p>Outside game: YES</p><p>Indoor</p>', null],
    ['<p>Outside game: No</p><p>Type of room: Indoor pool</p><p>Hotel: Outdoor</p>', null],
    ['<p>Number of Practice Courts: 3 (Outdoor)</p>', null],
    ['<p>Court conditions: TBC</p>', null],
    ['<p>VENUE TYPE: not indoor</p>', null],
    ['<!-- Court conditions: Outdoor --><script>Venue type: Outdoor</script>', null],
  ])('parses %s', (html, expected) => {
    expect(parseOverviewFields(html).venueType).toBe(expected);
  });

  it.each([
    ['INDOORS', 'Indoor'], ['outside', 'Outdoor'], ['semicovered', 'Covered'],
    ['covered (outdoor)', 'Covered'], ['outdoor (covered roof)', 'Covered'],
    ['outdoor / covered', 'Mixed'], ['3 indoor, 1 outdoor', 'Mixed'],
    ['2Outdoor /2 Indoor', 'Mixed'], ['indoor/outdoor', 'Mixed'],
    ['one (1) outdoor central court; six (6) covered courts', 'Mixed'],
    ['number of match courts: 5 court conditions: outdoor outside game: yes', 'Outdoor'],
    ['1 King Bed or 2 Single Beds, Standard Room', 'Unknown'], [null, 'Unknown'],
  ])('classifies %s', (raw, expected) => expect(courtCondition(raw)).toBe(expected));

  it('only uses the event path from FIP URLs', () => {
    expect(fipEventSlugFromUrl('https://www.padelfip.com/events/fip-gold-almaty-2026/')).toBe('fip-gold-almaty-2026');
    expect(fipEventSlugFromUrl('https://another.site/events/fip-gold-almaty-2026/')).toBeNull();
    expect(parseCourtConditions('Venue type: unknown')).toBeNull();
  });
});
