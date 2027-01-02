import { protectedImport } from '../import-revision'
import type { Facts } from './guide-facts'

// Ultra 1.2–1.4 only publish after all winner candidates have a decision.
// Only the original import can establish that a missing tag was declined.
// Unlinked sessions and later edits must not be treated as reviewed negatives.
export function reviewedUltraImport(document: unknown, revision?: number, writeId?: string | null) {
  if (!writeId || !document || typeof document !== 'object') return false
  const label = (document as { label?: unknown }).label
  if (revision !== 1 && (!protectedImport(
    (document as {setup?:{processedVideoId?:string}}).setup?.processedVideoId, revision
  ) || typeof label !== 'string' || !label.startsWith('LabVision Ultra 1.4 / '))) return false
  return (
    typeof label === 'string' &&
    /^LabVision Ultra 1\.[234] \/ [0-9a-f-]{36}$/i.test(label) &&
    label.endsWith(' / ' + writeId)
  )
}

export function winnerAssists(f?: Facts) {
  const rallies = f?.complete ?? 0
  const shots = f?.own ?? 0
  const matches = f?.assistMatches ?? 0
  const sequences = f?.winnerSequences ?? 0
  const reviewed = f?.reviewedSequences ?? 0
  const credited = f?.setupCredits ?? 0
  const sequence = rallies ? sequences : null
  const setup = rallies && reviewed === sequences ? credited : null
  return {
    sequence,
    setup,
    shots,
    matches,
    rallies,
    reviewed,
    credited,
    sequenceRate: shots && sequence !== null ? sequence / shots : null,
    setupRate: shots && setup !== null ? setup / shots : null,
    share: sequence && setup !== null ? setup / sequence : null,
  }
}
export type WinnerAssists = ReturnType<typeof winnerAssists>
