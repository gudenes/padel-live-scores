import { sequenceAssist } from '../sequence-assist'
import { isClutchPoint, productionPlayer } from '../methodology'
import type { contactLog, ContactRally } from '../contact-log'
import type { TimelinePoint } from '../tracking'
import type { Match } from './model'

// Add counts first. Never average rates between matches or mix invalid chains into shot denominators.
export type Facts = Record<string, number>
type SourceRally = ContactRally & { end?: { time?: number } }
export function guideFacts(
  points: TimelinePoint[],
  log: ReturnType<typeof contactLog>['log'],
  rallies: SourceRally[],
  unknown: (p: TimelinePoint) => boolean,
  reviewedWinners: boolean | ReadonlyMap<number, number> = false,
  onComplete?: (hits: ReturnType<typeof contactLog>['log'][number]['contacts'], band: number, point: TimelinePoint, assistant: number | null) => void,
) {
  const byId = new Map(log.map((l) => [l.id, l.contacts]))
  const source = new Map(rallies.map((r) => [r.id, r]))
  const slots = Array.from({ length: 4 }, (): Facts => ({}))
  let previous: string | undefined
  for (const p of points) {
    const hits = byId.get(p.id) ?? [],
      r = source.get(p.id),
      last = hits.length - 1
    const clutch = isClutchPoint(p)
    const classified = p.player != null && ['winner', 'forced', 'unforced'].includes(p.outcome)
    const forcing = p.outcome === 'forced',
      made = p.outcome === 'winner' || forcing
    const finisher = productionPlayer(p)
    const finishIndex = last - Number(forcing)
    const assistant = sequenceAssist(p, hits, r, unknown(p))
    const lengthBand = Math.min(4, Math.floor(hits.length / 5))
    const band = 'b' + lengthBand
    if (assistant !== undefined) onComplete?.(hits, lengthBand, p, assistant)
    for (let i = 0; i < 4; i++) {
      const c = slots[i],
        team = i < 2 ? 'a' : 'b',
        win = Number(p.winner === team)
      const inc = (k: string, v = 1) => {
        c[k] = (c[k] ?? 0) + v
      }
      const event = (k: string) => {
        inc(k)
        inc(k + 'W', win)
      }
      event('points')
      event(clutch ? 'clutch' : 'regular')
      if (previous) event(previous === team ? 'afterWin' : 'afterLoss')
      if (!unknown(p)) {
        const serving = p.server >> 1 === i >> 1
        event(serving ? 'serving' : 'returning')
        if (p.server === i) {
          event('serve')
          if (p.firstFaultAt) event('second')
        }
      }
      if (!classified) continue
      const produced = Number(made && finisher === i),
        ue = Number(p.outcome === 'unforced' && p.player === i)
      inc('classified')
      inc('winners', Number(p.outcome === 'winner' && p.player === i))
      inc('created', Number(forcing && finisher === i))
      inc('production', produced)
      inc('pairProduction', Number(made && finisher != null && win === 1))
      inc('ue', ue)
      inc('errors', Number(p.outcome !== 'winner' && p.player === i))
      if (clutch) {
        inc('pressureN')
        inc('pressureNet', produced - ue)
      }
      if (assistant === undefined) continue
      c.assistMatches = 1
      event('complete')
      event(band)
      inc('contacts', hits.length)
      inc(band + p.outcome + win)
      inc('finishes', produced)
      // A partner winner counts for the pair's rally win, but only the hitter's M06.
      const direct = Number(p.player === i && p.outcome === 'winner')
      inc('direct', direct)
      inc(band + 'Direct', direct)
      inc('drawn', Number(forcing && finisher === i))
      inc('misses', Number(p.player === i && p.outcome !== 'winner'))
      inc('unforced', ue)
      if (assistant === i) {
        inc('sequence') // Manual M10 also includes forced errors.
        if (p.outcome === 'winner') {
          inc('winnerSequences')
          if (p.assistBy === i) {
            inc('setupCredits')
            inc('reviewedSequences')
          } else if (p.assistBy == null && (reviewedWinners === true || (reviewedWinners && reviewedWinners.get(p.number) === i))) {
            inc('reviewedSequences')
          }
        }
      }
      const end = r?.end?.time
      if (end != null && Number.isFinite(end) && end >= hits[last].t! && end > hits[0].t!) {
        inc('seconds', end - hits[0].t!)
        inc('timedShots', hits.length)
        inc('timedFinishes', produced)
        inc('timed')
      }
      for (const [j, h] of hits.entries()) {
        if (h.player >> 1 === i >> 1) inc('pairShots')
        if (h.player !== i) continue
        inc('own')
        inc(band + 'Own')
        inc('shot_' + h.shot)
        if (produced && j === finishIndex) inc('made_' + h.shot)
      }
    }
    previous = p.winner
  }
  return slots
}
export function poolGuide(list: Match[], id: string) {
  const out: Facts = {}
  for (const m of list) {
    const i = m.players.findIndex((p) => p.id === id)
    if (i < 0) continue
    for (const entry of [m.tactics?.guide?.[i], m.guideTracking?.[i]]) {
      if (entry) for (const [k, v] of Object.entries(entry)) out[k] = (out[k] ?? 0) + v
    }
  }
  return out
}
