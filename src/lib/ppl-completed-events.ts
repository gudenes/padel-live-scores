/** Stable newest-first order for completed PPL events, without mutating input. */
export function sortCompletedPplEvents<T extends { id: string; ends_at: string; starts_at: string }>(events: readonly T[]): T[] {
  const time = (value: string) => {
    const n = Date.parse(value)
    return Number.isFinite(n) ? n : Number.NEGATIVE_INFINITY
  }
  return [...events].sort((a, b) =>
    time(b.ends_at) - time(a.ends_at) ||
    time(b.starts_at) - time(a.starts_at) ||
    a.id.localeCompare(b.id),
  )
}
