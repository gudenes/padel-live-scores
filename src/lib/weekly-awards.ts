import 'server-only'
import { CONFIRMED_WEEKLY_AWARDS } from './confirmed-weekly-awards'
import { readLocalWeeklyAwards } from './local-weekly-awards'

/** Production announcements are versioned, reviewed award records. */
export async function readWeeklyAwards(): Promise<unknown> {
  if (process.env.NODE_ENV === 'development') {
    const local = await readLocalWeeklyAwards()
    if (Array.isArray(local) && local.length) return local
  }
  return CONFIRMED_WEEKLY_AWARDS
}
