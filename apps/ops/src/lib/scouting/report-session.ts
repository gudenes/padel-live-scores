import 'server-only'
import { activeEdition } from './approved-match-details'
import { pgPool } from '@/lib/db'
import { canScout, canViewReports, canWriteSession } from '@/lib/scouting-permissions'
import { scoutingSession } from './request-session'
import type { SavedSession } from './saved-report'

export type InitialReport = {
  source: 'video' | 'admin'
  session: SavedSession
  canResume: boolean
  edition?: { unseen: number[] }
} | null

// Undefined means the existing client read should handle the error or retry.
// Null is an authoritative empty result, so PBP-only reports need no fetch.
export async function reportSession(id: string, original = false): Promise<InitialReport | undefined> {
  const user = (await scoutingSession())?.user
  if (!user || !canViewReports(user) || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return
  try {
    const { rows } = await pgPool().query(
      `
      select 'video' as source, players, document, revision, updated_at, assigned_scouter_user_id
      from operator_video_scouting_sessions where match_id=$1
      union all
      select 'admin', players, document, revision, updated_at, null
      from operator_scouting_sessions where match_id=$1
      and not exists(select 1 from operator_video_scouting_sessions where match_id=$1)
    `,
      [id],
    )
    if (!rows.length) return null
    const { source, players, document, revision, updated_at, assigned_scouter_user_id } = rows[0]
    const edition =
      source === 'video' && !original ? await activeEdition(id, revision, updated_at) : undefined
    if (edition)
      return {
        source,
        canResume: false,
        edition: { unseen: edition.unseen },
        session: {
          players,
          document: edition.document,
          revision,
          updated_at: new Date(updated_at).toISOString(),
        },
      }
    return {
      source,
      session: { players, document, revision, updated_at: new Date(updated_at).toISOString() },
      canResume: source === 'video' && canScout(user) && canWriteSession(user, { assigned_scouter_user_id }),
    }
  } catch {
    return undefined
  }
}
