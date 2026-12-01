import type { PremierCompletion, RaceSnapshot } from './types.ts'

/** Reconcile once per UTC day, at/after 08:00; missed runs catch up on restart. */
export function reconciliationDay(now: Date): string {
  return new Date(now.getTime() - 8 * 3_600_000).toISOString().slice(0, 10)
}
export function planRaceRefresh(previous: RaceSnapshot | null, premier: Record<string, PremierCompletion>, now: Date, baselineChanged = false) {
  const day = reconciliationDay(now)
  const old = previous?.refreshState?.premier ?? {}
  const affected = new Set<string>()
  let changed = false
  for (const id of new Set([...Object.keys(old), ...Object.keys(premier)])) {
    if (old[id]?.signature === premier[id]?.signature) continue
    changed = true
    for (const playerId of [...(old[id]?.playerIds ?? []), ...(premier[id]?.playerIds ?? [])]) affected.add(playerId)
  }
  const daily = !previous?.refreshState || previous.refreshState.reconciledOn !== day
  return { reason: daily ? 'daily' as const : baselineChanged ? 'baseline' as const : changed ? 'premier' as const : 'idle' as const,
    affected, day }
}
export function raceCheckIsStale(snapshot: Pick<RaceSnapshot, 'checkedAt' | 'computedAt'>, now = Date.now()) {
  const checked = Date.parse(snapshot.checkedAt || snapshot.computedAt)
  return !Number.isFinite(checked) || now - checked > 5 * 60_000
}
