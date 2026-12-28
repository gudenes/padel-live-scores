import { conversion } from '../../../players/analysis/smashStats'
import type { ShotEvent } from '@/lib/lab-vision/shot-map'
import type { ReportView } from '@/lib/scouting/report-view'
import { contactZone, smashOutcome } from '@/lib/scouting/intelligence/profile-analysis'

type Scope = ReportView['scopes'][string]
type Location = Pick<
  ShotEvent,
  'rallyId' | 'touchIndex' | 'playerId' | 'shotType' | 'status' | 'reason' | 'normalizedM'
>

// A map may add a contact position, never a new attempt or a different outcome.
export function matchShotSelection(
  scope: Pick<Scope, 'points' | 'contacts'>,
  players: { id: string }[],
  events: Location[],
  slot: number | null,
) {
  const positions = new Map<string, Location | null>()
  for (const e of events) {
    if (e.touchIndex == null) continue
    const key = e.rallyId + '/' + e.touchIndex
    positions.set(key, positions.has(key) ? null : e)
  }
  const points = new Map(scope.points.map((p) => [p.id, p]))
  return scope.contacts.log.flatMap(({ id, contacts }) => {
    const point = points.get(id)
    // A reviewed net-post loss is a ruling, not an error on the last legal contact.
    if (!point || !['winner', 'forced', 'unforced'].includes(point.outcome)) return []
    return contacts.flatMap((hit, i) => {
      if (slot != null && hit.player !== slot) return []
      const final = i === contacts.length - 1
      const type = final && point.smash ? 'smash' : hit.shot
      if (type !== 'smash') return []
      const key = id + '/' + hit.touchIndex
      const e = positions.get(key)
      const xy =
        e?.status === 'provisional' &&
        !e.reason &&
        e.playerId === players[hit.player]?.id &&
        e.shotType === type &&
        e.normalizedM?.length === 2 &&
        e.normalizedM.every((v) => Number.isFinite(v) && v >= 0 && v <= 10)
          ? e.normalizedM
          : null
      const outcome = smashOutcome(
        point.outcome,
        contacts.length - i - 1,
        hit.player,
        contacts[i + 1]?.player,
      )
      return [
        {
          point: point.number,
          player: hit.player,
          type,
          kind: hit.smashType,
          result: outcome,
          cell: xy ? contactZone([xy[0], 10 - xy[1]]) : -1,
          won: point.winner === (hit.player < 2 ? 'a' : 'b'),
          xy,
        },
      ]
    })
  })
}

// Full-match and set totals include attempts without location data.
export function smashTotals(
  scope: Scope,
  players: { id: string }[],
  slot: number | null,
  rows = matchShotSelection(scope, players, [], slot),
) {
  const selected = scope.stats.filter((_, i) => slot == null || i === slot)
  const n = selected.reduce((sum, s) => sum + s.smashes, 0)
  const winners = selected.reduce((sum, s) => sum + s.smashWinners, 0)
  // Profile and match use identical contact outcomes. Older reports can
  // have attempts recorded only in the scorebook, without a contact log.
  const counted = conversion(rows)
  if (counted.n === n && counted.winners === winners) return counted
  const errors = selected.reduce((sum, s) => sum + (s.smashErrorsGenerated ?? 0), 0)
  return { n, winners, errors, made: winners + errors }
}

export function conversionDetail({ winners, errors }: { winners: number; errors: number }) {
  return (
    winners +
    (winners === 1 ? ' winner + ' : ' winners + ') +
    errors +
    (errors === 1 ? ' opponent error' : ' opponent errors')
  )
}
