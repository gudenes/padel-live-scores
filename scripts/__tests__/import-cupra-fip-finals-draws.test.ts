import type { Match } from '../../src/types/match'
import { describe, expect, it } from 'vitest'
import { buildImport, fixture } from '../import-cupra-fip-finals-draws.mjs'
import { buildBracket } from '../../src/app/[locale]/(app)/tournaments/[id]/bracket-builder'

const entries = ['men', 'women'].flatMap(category => fixture[category].map(([a,b], i) => ({
  category, player1_name: a, player2_name: b,
  player1_id: `${category}-${i}-a`, player2_id: `${category}-${i}-b`,
  player1_country: 'ES', player2_country: 'ES',
})))

describe('official FIP Finals PDF import', () => {
  it('renders all opening matchups in PDF order with later rounds still TBD', () => {
    const { matches, draws } = buildImport(entries)
    expect(matches).toHaveLength(16)
    expect(draws).toHaveLength(32)
    for (const category of ['men', 'women']) {
      const rows = matches.filter(m => m.category === category)
      // Deliberately reverse input: ordering must survive arbitrary database order.
      const bracket = buildBracket([...rows].reverse() as unknown as Match[], 16)
      expect(bracket.filter(n => n.round === 'R16').map(n => n.match?.id)).toEqual(rows.map(m => m.id))
      expect(bracket.filter(n => n.round !== 'R16').every(n => n.match === null)).toBe(true)
      expect(rows.every(m => !m.widget_id_composite && !m.scheduled_at && !m.winner_pair)).toBe(true)
      expect(draws.filter(d => d.category === category && d.seed).map(d => d.seed).sort()).toEqual([1,2,3,4])
    }
    expect(draws.filter(d => d.marker === 'WC').map(d => [d.category, d.draw_position])).toEqual([['men',2],['women',15]])
    expect(new Set(matches.map(m => m.id)).size).toBe(16)
    expect(buildImport(entries)).toEqual({ matches, draws })
  })
  it('refuses unresolved or ambiguous players before writing', () => {
    expect(() => buildImport(entries.slice(1))).toThrow('Unresolved')
    expect(() => buildImport([...entries, {...entries[0], player1_id:'conflicting-id'}])).toThrow('Ambiguous')
  })
})
