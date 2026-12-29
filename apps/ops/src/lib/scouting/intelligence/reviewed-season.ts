import type { HistoryMatch } from './data'
import type { SessionRow } from './model'

// Opt-in applies to this exact published revision only. A changed parent must
// be reviewed again. Never turn arbitrary research rows into season sessions.
export const seasonCredits = [{
  match: '15cb140c-58a4-4285-b8a4-cbc1f7318734',
  digest: '118a295dba422e09d2657fd54f497f86cebc5d6c6903618285cdfce2b07e56fc',
}, {
  match: '0d298c57-6016-40f0-9ba3-25c766d8273e',
  digest: '4a376c5398d7b01392efc3c975b7b560bf07fb8b9a160e3a86bb368bc47c1d8b',
}] as const

export async function reviewedSeasonRow(
  id: string,
  history: HistoryMatch[],
  sessions: Pick<SessionRow, 'match_id' | 'manual'>[],
): Promise<(SessionRow & {version: string}) | null> {
  const seasonCredit = seasonCredits.find(r => r.match === id) ??
    (/^[0-9a-f-]{36}$/.test(id) ? (await (await import('../office-publication')).activeApproval(id))?.release : null)
  if (!seasonCredit) return null
  const match = history.find(m => m.id === id && !m.manual)
  if (!match || match.status !== 'finished' || !match.date ||
      sessions.some(s => s.match_id === id && !s.manual)) return null

  // Reuse the report's validation of the archive, identities, score, video
  // and tracking. Its SQL also checks both scout tables again before returning.
  const { provisionalReport } = await import('../provisional-report')
  const published = await provisionalReport(id, null)
  if (!published || published.digest !== seasonCredit.digest) return null
  return projectReviewedSeason(match,published)
}

export function projectReviewedSeason(match: HistoryMatch, published: NonNullable<Awaited<ReturnType<typeof import('../provisional-report').provisionalReport>>>): (SessionRow & {version: string}) | null {
  const id = match.id
  if (match.manual || match.status !== 'finished' || !match.date) return null
  const { session } = published.initialReport
  if (match.playerIds.length !== 4 || session.players.some((p,i) => p.id !== match.playerIds[i])) return null

  // Exclude low-confidence serve locations only from placement splits. Keep
  // the server, return, point outcome and original replay document intact.
  const document = structuredClone(session.document) as {
    rallies: {point?: {opening?: Record<string, unknown>}; undone?: boolean}[]
  }
  const rallies = document.rallies.filter(r => r.point && !r.undone)
  if (rallies.length !== published.details.evidence.coverage?.total) return null
  for (const n of published.details.gaps) {
    const point = rallies[n - 1]?.point
    if (!point?.opening) return null
    const opening = { ...point.opening }
    delete opening.servePlacement
    delete opening.bounceX
    delete opening.bounceY
    point.opening = opening
  }
  return {
    ...session, document, match_id: id, manual: false, source: 'video',
    date: match.date, tournament: match.tournament, round: match.round,
    declinedAssists: published.declinedAssists,
    version: 'reviewed:' + published.digest,
  }
}
