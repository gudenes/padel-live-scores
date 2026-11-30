// Shared by tournament and projection routes so their navigation stays aligned.
export const DRAW_TIERS: ReadonlySet<string> = new Set([
  'major', 'p1', 'p2', 'finals',
  'fip_bronze', 'fip_silver', 'fip_gold', 'fip_platinum', 'fip_finals',
])
