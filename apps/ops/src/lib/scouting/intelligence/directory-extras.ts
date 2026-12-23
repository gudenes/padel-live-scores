import type { Match } from './model'

// Only computed while indexing an individual player's season. No new database reads.
export function directoryExtras(matches: Match[], id: string) {
  const x = {
    assists: 0,
    forced: 0,
    created: 0,
    recovery: 0,
    smashErrors: 0,
    smashCreated: 0,
    smashPoints: 0,
    pointsWon: 0,
    ties: 0,
    tiesWon: 0,
    thirds: 0,
    thirdsWon: 0,
    sets: 0,
    setsWon: 0,
    comebacks: 0,
    firstLost: 0,
    volley: 0,
    lob: 0,
    bandeja: 0,
    vibora: 0,
    bajada: 0,
    wall: 0,
    groundstroke: 0,
    return: 0,
    serve: 0,
    drop: 0,
    volleyUE: 0,
    lobUE: 0,
    returnUE: 0,
    wallUE: 0,
    tagged: 0,
  }
  for (const match of matches) {
    const index = match.players.findIndex((p) => p.id === id)
    if (index < 0) continue
    const s = match.stats[index]
    const team = index < 2 ? 'a' : 'b'
    x.assists += s.assists
    x.forced += s.forced
    x.created += s.forcedErrorsCreated
    x.recovery += s.recoveryWinners
    x.smashErrors += s.smashErrors
    x.smashCreated += s.smashErrorsGenerated
    x.smashPoints += s.smashPointsWon
    for (const p of match.points) if (p.winner === team) x.pointsWon++
    for (const k of [
      'volley',
      'lob',
      'bandeja',
      'vibora',
      'bajada',
      'wall',
      'groundstroke',
      'return',
      'serve',
      'drop',
    ] as const) {
      x[k] += s.shots[k]?.winners ?? 0
    }
    for (const k of ['volley', 'lob', 'return', 'wall'] as const) x[`${k}UE`] += s.shots[k]?.unforced ?? 0
    if (match.points.some((p) => p.shot !== 'unrecorded')) x.tagged++
    if (!match.winner) continue
    setOutcomes(match, team, x)
  }
  return x
}
export type DirectoryExtras = ReturnType<typeof directoryExtras>

export function setOutcomes(
  match: Match,
  team: 'a' | 'b',
  x = { sets: 0, setsWon: 0, ties: 0, tiesWon: 0, thirds: 0, thirdsWon: 0, firstLost: 0, comebacks: 0 },
) {
  const sets = match.score.trim().split(/\s+/)
  for (const [i, set] of sets.entries()) {
    const [a, b] = set.split('–').map(Number)
    if (!Number.isFinite(a + b) || a === b) continue
    const won = team === 'a' ? a > b : b > a
    x.sets++
    x.setsWon += Number(won)
    if (Math.max(a, b) === 7 && Math.min(a, b) === 6) {
      x.ties++
      x.tiesWon += Number(won)
    }
    if (i === 2) {
      x.thirds++
      x.thirdsWon += Number(won)
    }
    if (!i && !won) {
      x.firstLost++
      x.comebacks += Number(match.winner === team)
    }
  }
  return x
}
