import { readFileSync } from 'node:fs'
import type { Facts } from './guide-facts'
import type { Match } from './model'

// Local, read-only tracking pilot. Only use derived counters for the exact published session.
// Publication in other environments requires revisioned tracking aggregates.
type Sample = {
  id: string
  revision: number
  updated: string
  rich: boolean
  stats: Facts[]
  slots: string[]
}
export function pilotLookup() {
  const path = process.env.NODE_ENV === 'development' && process.env.PLAYER_METRIC_PILOT
  if (!path) return
  try {
    const samples = new Map<string, Sample>(
      JSON.parse(readFileSync(path, 'utf8')).map((s: Sample) => [s.id, s]),
    )
    return (m: Match, updated: Date | string) => {
      const s = samples.get(m.id)
      if (
        !s?.rich ||
        m.manual ||
        !m.video ||
        s.revision !== m.sessionRevision ||
        Date.parse(s.updated) !== new Date(updated).getTime() ||
        s.slots?.length !== 4 ||
        !m.players.every((p, i) => s.slots[i] === p.id) ||
        s.stats.length !== 4 ||
        s.stats[0].all !== m.points.length
      )
        return
      return s.stats.map((x, i) => {
        const y: Facts = {
          pilotMatches: 1,
          pilotPoints: x.all,
          pilotSeconds: x.sec,
          otherMetres: s.stats[i ^ 2].metres + s.stats[i ^ 3].metres,
          teamMetres: x.metres + s.stats[i ^ 1].metres,
          teamNet: x.net + s.stats[i ^ 1].net,
          otherNet: s.stats[i ^ 2].net + s.stats[i ^ 3].net,
        }
        for (const [k, v] of Object.entries(x)) {
          if (
            /^(obs[SR]?|[SR]?(net|mid|back)|last|endnetW?|width|depth|dist|aligned|sep1W?|changes|switch[WP]?|rec[WP]?|full[WHTO]?|metres|reply(OK)?|respM|partM|contact[1-6]([n]|[SR]N?)?|sm(front|net|mid|back)?[LR]?[HO]|shot_smash_H)$/.test(
              k,
            )
          )
            y[k] = v
        }
        return Object.values(y).every(Number.isFinite) ? y : {}
      })
    }
  } catch {
    console.warn('Tracking sample unavailable. Other player metrics remain available.')
    return
  }
}
