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

// Bordeaux QF P72 has two broadcast cuts that still alternate teams. The
// immutable saved rally predates gap annotations in the native contact log.
// Match the run-specific ID and the actual cuts, not an elapsed-time threshold.
// A later chart with both exchanges restored can qualify normally.
function interruptedSequence(id: string, hits: Contacts) {
  // México QF P48 resumes on slow-motion replay after a frozen picture.
  // The frozen review and its signed delivery have separate run IDs.
  if (id === '450e7a2e-94b8-8d4a-a87f-2cb20466a8cb' || id === 'a05aff11-55f9-87ee-a3a0-686aca669a6b')
    return hits.some((h, i) => h.t === 1905.39 && hits[i + 1]?.t === 1926.7)
  if (id !== 'c2f9a4f4-2e95-8726-a91e-ff39017fd05b') return false
  return hits.some((h, i) =>
    (h.t === 3032.02 && hits[i + 1]?.t === 3034.17) ||
    (h.t === 3035.8 && hits[i + 1]?.t === 3042.06)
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
    !interruptedSequence(p.id, hits) &&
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
