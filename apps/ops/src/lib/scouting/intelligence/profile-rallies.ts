import { getDeuceRule } from '../scoring'
import type { contactLog } from '../contact-log'
import type { TimelinePoint } from '../tracking'
import type { Rally } from './profile-analysis'

// Survive Next server bundle boundaries, but never serialize the other
// players' contacts with the directory, comparison or player responses.
export const profileRallies = Symbol.for('padel.profile.rallies.v1')
export type WithRallies = { [profileRallies]?: Rally[] }

function side(p: TimelinePoint, receiver?: number) {
  const before = p.before
  if (!before) return null
  const { a, b } = before.currentGame
  const choice = p.star || (a === 40 && b === 40 && getDeuceRule(before.config) === 'golden-point')
  if (choice) return receiver == null ? null : receiver === 0 || receiver === 3 ? 'right' : 'left'
  const played = (x: number | 'Adv') =>
    before.phase === 'playing' ? [0, 15, 30, 40, 'Adv'].indexOf(x) : Number(x)
  if (played(a) < 0 || played(b) < 0) return null
  return (played(a) + played(b)) % 2 === 0 ? 'right' : 'left'
}

export function savedRallies(
  timeline: TimelinePoint[],
  log: ReturnType<typeof contactLog>['log'],
  unknown: (p: TimelinePoint) => boolean,
) {
  const byId = new Map(log.map((e) => [e.id, e.contacts]))
  const rows: Rally[] = []
  for (const p of timeline) {
    const contacts = byId.get(p.id)
    if (!contacts || !p.before) continue
    const reply = contacts.find((h) => h.shot === 'return')
    const receiver = reply?.order?.indexOf(reply.player)
    const x = p.opening?.bounceX,
      placement = p.opening?.servePlacement
    const serve =
      placement && placement !== 'unknown'
        ? placement
        : x != null && x >= 0 && x <= 5
          ? ['t', 'middle', 'wide'][Math.min(2, Math.floor((x * 3) / 5))]
          : 'unknown'
    const hits = contacts.map((h, i) => ({
      slot: h.player,
      shot: i === contacts.length - 1 && p.smash ? 'smash' : h.shot,
      kind: h.smashType,
      side: h.side,
      flight: h.returnType,
      touch: h.touchIndex,
    }))
    const following = reply ? contacts[contacts.indexOf(reply) + 1] : null
    const thirdKnown =
      !!reply && reply.touchIndex != null && (!following || following.touchIndex === reply.touchIndex + 1)
    rows.push({
      id: p.id,
      n: p.number,
      server: unknown(p) ? -1 : p.server,
      winner: p.winner,
      outcome: p.outcome,
      side: side(p, receiver != null && receiver >= 0 ? receiver : undefined),
      serve,
      dir: p.opening?.returnDirection,
      hits,
      thirdKnown,
    })
  }
  return rows
}
