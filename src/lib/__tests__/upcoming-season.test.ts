import { describe, expect, it } from 'vitest'
import { calendarLink, carouselWindow, withoutFipAliases } from '../upcoming-season'

const now = Date.parse('2026-12-18T12:00Z')
const gold = { starts_at: '2027-01-04T00:00Z', level: 'fip_gold' }
const bronze = { starts_at: '2027-01-11T00:00Z', level: 'fip_bronze' }

describe('season handoff', () => {
  it('previews upcoming FIP events in order during a break and links to the correct season', () => {
    expect(carouselWindow([bronze, gold, { ...gold, starts_at: '2027-03-01' }], now)).toEqual([gold, bronze])
    expect(calendarLink(gold)).toBe('/tournaments?circuit=fip&year=2027')
    expect(calendarLink()).toBe('/tournaments')
  })
  it('keeps the existing week when it contains upcoming tournaments', () => {
    const next = { starts_at: '2026-12-21', level: 'p2' }
    expect(carouselWindow([gold, next], now)).toEqual([next])
    expect(calendarLink(next)).toBe('/tournaments?circuit=premier&year=2026')
  })
  it('collapses known aliases only when the edition and dates match', () => {
    const short = { ...bronze, name: 'FIP BRONZE COM. VALENCIANA I', country: 'ES', ends_at: '2027-01-31' }
    const full = { ...short, name: 'FIP BRONZE COMUNIDAD VALENCIANA I' }
    const other = { ...short, name: short.name + 'I' }
    expect(withoutFipAliases([short, full, other])).toEqual([full, other])
    expect(withoutFipAliases([short])).toEqual([short])
  })
})
