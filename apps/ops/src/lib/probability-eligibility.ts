// Keep in sync with the probability-eligibility module in the other service.
// Explicit allowlist: historical WPT and lower FIP tiers are not in scope.
export const PROBABILITY_LEVELS = ['major', 'p1', 'p2', 'finals', 'fip_platinum']
export const PBP_RECENCY_MS = 2 * 60 * 1000

export function isProbabilityLevel(level: string | null | undefined): boolean {
  return !!level && PROBABILITY_LEVELS.includes(level.toLowerCase())
}
