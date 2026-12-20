import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { tournamentArtwork } from '../fip-artwork'

const event = { name: 'FIP GOLD PUNTA DEL ESTE', level: 'fip_gold', starts_at: '2027-01-04' }
describe('FIP season artwork', () => {
  it('uses the specific poster as soon as one is set', () => {
    expect(tournamentArtwork({ ...event, cover_image_url: '/ops.webp' })).toBe('/ops.webp')
  })
  it('keeps the artwork scoped to its circuit and season', () => {
    expect(tournamentArtwork({ ...event, starts_at: '2026-01-04' })).toBeNull()
    expect(tournamentArtwork({ ...event, level: 'p1' })).toBeNull()
    expect(tournamentArtwork({ ...event, level: 'fip_championship' })).toBeNull()
  })
  it.each([
    ['fip_gold', 'Punta del Este', 'fip-2027'],
    ['fip_bronze', 'Melbourne', 'fip-2027'],
    ['fip_silver', 'Caen', 'fip-2027'],
    ['fip_promises', 'Promises', 'fip-promises-2027'],
    ['fip_beyond', 'FIP Beyond B1', 'fip-beyond-b1'],
    ['fip_beyond', 'FIP Beyond B2', 'fip-beyond-b2'],
    ['fip_beyond', 'FIP Beyond B3', 'fip-beyond-b3'],
    ['fip_beyond', 'FIP Beyond', 'fip-beyond'],
  ])('ships the official artwork for %s %s', (level, name, file) => {
    const path = tournamentArtwork({ ...event, level, name })
    expect(path).toBe(`/images/tournaments/${file}.webp`)
    expect(existsSync('public' + path)).toBe(true)
  })
})
