import type { HistoryMatch } from './data'
import type { Match, Person } from './model'

export type Snapshot = { people: Person[]; matches: Match[]; history: HistoryMatch[]; excluded: number }
export type Projections = Map<string, Match | null>
type Cache = {
  current?: Snapshot
  projections: Projections
  freshUntil: number
  stamp?: string
  reloadAt?: number
  generation: number
  pending?: Promise<Snapshot>
}

// Next bundles instrumentation, API handlers and pages separately. Keep one
// process-local snapshot, never a user's identity, watchlist or permissions.
const host = globalThis as typeof globalThis & { padelIntelligenceV3?: Cache }
export const cache: Cache = (host.padelIntelligenceV3 ??= {
  projections: new Map(),
  freshUntil: 0,
  generation: 0,
})

export function invalidateIntelligence() {
  cache.generation++
  cache.freshUntil = 0
}
