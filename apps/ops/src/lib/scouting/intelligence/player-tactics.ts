import { unknownServer, type ServerSetup } from '../sequence-assist'
import { isClutchPoint } from '../methodology'
import { getDeuceRule } from '../scoring'
import { guideFacts } from './guide-facts'
import { profileRallies, savedRallies } from './profile-rallies'
import { contactLog, type ContactRally } from '../contact-log'
import type { TimelinePoint } from '../tracking'
import type { Shot } from '../shots'
import type { Match } from './model'

// Point-level provenance stays on the server alongside the saved contact log.
export const playContext = Symbol.for('padel.complete-play.v1')
export type PlayContext = {
  assistant: number | null
  setup: boolean
  clutch: boolean
  golden: boolean
  tie: boolean
  seconds: number | null
  recovery: boolean
  recoveredByRival?: number
}
export const zones = ['t', 'middle', 'wide'] as const
function empty() {
  return {
    shots: {} as Partial<Record<Shot, number>>,
    serves: 0,
    won: 0,
    doubleFaults: 0,
    placement: { t: 0, middle: 0, wide: 0 },
  }
}
export type PlayerTactics = ReturnType<typeof empty>
type Source = {
  rallies?: (ContactRally & { undone?: boolean; point?: unknown; end?: { time?: number } })[]
  setup?: ServerSetup
}

// Use the report's contact reconciliation so a tagged final tap and its point count once.
export function matchTactics(
  timeline: TimelinePoint[],
  source?: Source,
  reviewedWinners: boolean | ReadonlyMap<number, number> = false,
) {
  const slots = Array.from({ length: 4 }, empty)
  const rallies = source?.rallies?.filter((r) => r.point && !r.undone) ?? []
  const { log } = contactLog(timeline, rallies)
  for (const { contacts } of log) {
    for (const { player, shot } of contacts) {
      if (!shot || shot === 'serve') continue
      const counts = slots[player].shots
      counts[shot] = (counts[shot] ?? 0) + 1
    }
  }
  const unknown = (p: TimelinePoint) => unknownServer(p, source?.setup)
  Object.defineProperty(slots, profileRallies, { value: savedRallies(timeline, log, unknown) })
  for (const p of timeline) {
    if (p.outcome === 'unclassified' || unknown(p)) continue
    const team = p.server < 2 ? 'a' : 'b'
    const stats = slots[p.server]
    stats.serves++
    if (p.winner === team) stats.won++
    if (p.outcome === 'double_fault') {
      stats.doubleFaults++
      continue
    }
    // Serve placement must come from the serve itself. Receiver positions are not bounce locations.
    const placement = p.opening?.servePlacement
    const x = p.opening?.bounceX
    // Same three equal bands as validateOpening, measured from the centre line.
    const zone =
      placement && placement !== 'unknown'
        ? placement
        : x != null && x >= 0 && x <= 5
          ? zones[Math.min(2, Math.floor((3 * x) / 5))]
          : null
    if (zone) stats.placement[zone]++
  }
  const context = new Map<string, PlayContext>()
  const ends = new Map(rallies.map((r) => [r.id, r.end?.time]))
  const guide = guideFacts(timeline, log, rallies, unknown, reviewedWinners, (hits, _band, p, assistant) => {
    const end = ends.get(p.id),
      start = hits[0].t!
    const seconds =
      end != null && Number.isFinite(end) && end >= hits[hits.length - 1].t! && end > start
        ? end - start
        : null
    context.set(p.id, {
      assistant,
      setup: assistant !== null && p.assistBy === assistant,
      clutch: isClutchPoint(p),
      golden:
        p.before?.phase === 'playing' &&
        p.before.currentGame?.a === 40 &&
        p.before.currentGame?.b === 40 &&
        getDeuceRule(p.before.config) === 'golden-point',
      tie: p.before?.phase === 'tiebreak',
      seconds,
      recovery: !!p.recovery,
      recoveredByRival: p.recoveredSmashBy,
    })
  })
  Object.defineProperty(slots, playContext, { value: context })
  Object.defineProperty(slots, 'guide', { value: guide })
  return slots as typeof slots & { guide?: typeof guide; [playContext]?: Map<string, PlayContext> }
}

export function playerTactics(matches: Match[], id: string) {
  const total = empty()
  for (const m of matches) {
    const stats = m.tactics?.[m.players.findIndex((p) => p.id === id)]
    if (!stats) continue
    for (const key of Object.keys(stats.shots) as Shot[]) {
      total.shots[key] = (total.shots[key] ?? 0) + stats.shots[key]!
    }
    total.serves += stats.serves
    total.won += stats.won
    total.doubleFaults += stats.doubleFaults
    for (const zone of zones) total.placement[zone] += stats.placement[zone]
  }
  return total
}
