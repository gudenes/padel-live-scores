import { expect, it } from 'vitest'
import { DRAW_TIERS } from '../draw-tiers'

it('supports FIP Finals alongside existing draw-bearing tournaments', () => {
  for (const tier of ['major', 'p1', 'p2', 'finals', 'fip_bronze', 'fip_silver', 'fip_gold', 'fip_platinum', 'fip_finals']) {
    expect(DRAW_TIERS.has(tier)).toBe(true)
  }
  for (const tier of ['', 'fip_other', 'ppl']) expect(DRAW_TIERS.has(tier)).toBe(false)
})
