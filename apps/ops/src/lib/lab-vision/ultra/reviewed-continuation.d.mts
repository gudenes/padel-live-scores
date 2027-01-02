export function continuation(chart: unknown): undefined | {
  id: string; blind: string; source: string; delivery: string; prefix: number; total: number; point: number; start?: number
  externalCut?: boolean; linkedSupplement?: boolean; scoreGap?: boolean; insertion?: number; archive?: 'laterObservations' | 'observationLedger'; linked?: boolean; embedded?: boolean; gaps?: { n: number; server: number }[]
}
export function reviewedOpportunities(chart: unknown): {serves: number[]; returns: number[]} | null
export function hiddenOpening(chart: unknown, p: unknown, n: number): boolean
export function matchesContinuationOrder(chart: unknown, tail: unknown): boolean
export function checkVisiblePrefix(chart: unknown, original: unknown): boolean
export function untimedFault(chart: unknown, p: unknown, n: number): boolean
export function replayObservation(chart: unknown, point: number, index: number): boolean
export function reviewedBreaks(chart: unknown, p: unknown, n: number): number[] | null

export function broadcastGap(chart: unknown): { after: number; maximum: number; time: number } | null
