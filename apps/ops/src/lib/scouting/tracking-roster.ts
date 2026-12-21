/** Player IDs follow roster order. The four calibration markers have their own order. */
export function fourPlayerIds(ids: unknown): ids is string[] {
  return Array.isArray(ids) && ids.length === 4 && new Set(ids).size === 4 &&
    ids.every(id => typeof id === 'string' && id.length <= 100 && !!id.trim() && !id.startsWith('unknown-'))
}

export function sameRoster(ids: unknown, roster: unknown) {
  return fourPlayerIds(ids) && fourPlayerIds(roster) && ids.every((id, i) => id === roster[i])
}

type Player = {id: string; name: string}
type Track = {id: string | null; name: string; team: number}

// Keep the report's exact-name fallback for legacy results. Never infer identity from array order.
export function linkedTrack<T extends Track>(player: Player, index: number, tracks: T[]) {
  const exact = tracks.filter(track => track.id && track.id === player.id)
  const matches = exact.length ? exact : tracks.filter(track => !track.id && track.name === player.name)
  return matches.length === 1 && matches[0].team === Math.floor(index / 2) ? matches[0] : undefined
}

export function linkedPlayers(roster: Player[], tracks: Track[]) {
  return roster.filter((player, index) => linkedTrack(player, index, tracks)).length
}
