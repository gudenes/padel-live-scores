export function continuation(chart: unknown): undefined | {
  id: string; blind: string; source: string; delivery: string; prefix: number; total: number; point: number; start?: number
  linked?: boolean; embedded?: boolean; gaps?: { n: number; server: number }[]
}
export function hiddenOpening(chart: unknown, p: unknown, n: number): boolean
export function matchesContinuationOrder(chart: unknown, tail: unknown): boolean
