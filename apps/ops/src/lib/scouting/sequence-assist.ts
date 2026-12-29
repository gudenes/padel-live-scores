import type { contactLog, ContactRally } from './contact-log'
import type { TimelinePoint } from './tracking'
import { productionPlayer } from './methodology'

type Contacts = ReturnType<typeof contactLog>['log'][number]['contacts']
export type ServerSetup = { firstServer: number; firstServerUnknown?: boolean; otherServerUnknown?: boolean }

export function unknownServer(p: TimelinePoint, setup?: ServerSetup) {
  return (
    !!setup &&
    !!(Math.floor(setup.firstServer / 2) === Math.floor(p.server / 2)
      ? setup.firstServerUnknown
      : setup.otherServerUnknown)
  )
}

// M10 and v2.0 use the same validated chain. A forced error ends one shot after the finish.
export function sequenceAssist(
  p: TimelinePoint,
  hits: Contacts,
  r: ContactRally | undefined,
  unknown: boolean,
) {
  const last = hits.length - 1
  const classified = p.player != null && ['winner', 'forced', 'unforced'].includes(p.outcome)
  const forcing = p.outcome === 'forced'
  const finisher = productionPlayer(p)
  const finishIndex = last - Number(forcing)
  const valid =
    classified &&
    !unknown &&
    !!r?.observations?.serve &&
    hits[0]?.shot === 'serve' &&
    hits[0].player === p.server &&
    hits[last].player === p.player &&
    (!forcing || (finisher != null && hits[finishIndex]?.player === finisher)) &&
    hits.every(
      (h, j) =>
        h.shot &&
        Number.isFinite(h.t) &&
        (j === 0 || (h.player >> 1 !== hits[j - 1].player >> 1 && h.t! > hits[j - 1].t!)),
    )

  if (!valid) return undefined
  return finisher != null && hits[finishIndex - 2]?.player === (finisher ^ 1) ? finisher ^ 1 : null
}
