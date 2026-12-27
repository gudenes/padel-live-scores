export type GameResult = { set: number; winner: 1 | 2; tiebreak: boolean | null; server: 1 | 2 | null }
type Score = { a: number; b: number }
export type Comparison = { label: string; left: number; right: number }

export function matchBreakdown(
  sets: Score[],
  games: GameResult[] | null | undefined,
  swapped: boolean,
  finished: boolean,
): Comparison[] {
  if (!sets.length) return []
  const a = sets.reduce((n, s) => n + s.a, 0),
    b = sets.reduce((n, s) => n + s.b, 0)
  const totals = { label: 'Games won', left: a, right: b }
  const scoreOnly = [
    ...(finished
      ? [
          {
            label: 'Sets won',
            left: sets.filter((s) => s.a > s.b).length,
            right: sets.filter((s) => s.b > s.a).length,
          },
        ]
      : []),
    totals,
  ]
  if (!games?.length || games.length !== a + b) return scoreOnly
  const holds = { label: 'Service holds', left: 0, right: 0 }
  const breaks = { label: 'Breaks of serve', left: 0, right: 0 }
  // Only compare service games when every set reconciles with the published score.
  for (const [i, score] of sets.entries()) {
    const results = games.filter((g) => g.set === i + 1)
    if (
      results.length !== score.a + score.b ||
      results.filter((g) => g.winner === (swapped ? 2 : 1)).length !== score.a
    )
      return scoreOnly
    const hasTiebreak = Math.max(score.a, score.b) === 7 && Math.min(score.a, score.b) === 6
    if (results.filter((g) => g.tiebreak).length !== Number(hasTiebreak)) return scoreOnly
    for (const g of results) {
      if (g.tiebreak) continue
      if (g.tiebreak === null || !g.server) return scoreOnly
      const stat = g.winner === g.server ? holds : breaks
      stat[g.winner === (swapped ? 2 : 1) ? 'left' : 'right']++
    }
  }
  return [totals, holds, breaks]
}
