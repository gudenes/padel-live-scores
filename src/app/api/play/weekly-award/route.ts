import { requirePlayAccess } from '@/lib/play-access'
import { readWeeklyAwards } from '@/lib/weekly-awards'
import { selectWeeklyAward } from '@/lib/play-weekly-award'
import { playNotFound } from '../_shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const access = await requirePlayAccess()
  if (!access) return playNotFound()
  const raw = Number(new URL(request.url).searchParams.get('week') ?? 0)
  if (!Number.isInteger(raw) || raw < 0 || raw > 520) return Response.json({ error: 'invalid_week' }, { status: 400, headers })
  try {
    const award = selectWeeklyAward(await readWeeklyAwards(), raw)
    const empty = () => Response.json({ award: null, viewerKey: access.userId }, { headers })
    if (!award || award.weekOffset > 520) return empty()
    // Public Predict uses profiles for membership. The old invite list omits
    // players who joined after launch. Only the server-confirmed ID is looked up.
    const profile = await access.supabase.from('profiles').select('id,display_name')
      .eq('id', award.winnerUserId).maybeSingle()
    if (profile.error) throw new Error('winner_lookup_failed')
    if (!profile.data?.display_name?.trim()) return empty()
    return Response.json({ award: { ...award, winnerName: profile.data.display_name.trim(), isWinner: access.userId === award.winnerUserId }, viewerKey: access.userId }, { headers })
  } catch {
    return Response.json({ error: 'award_unavailable' }, { status: 503, headers })
  }
}
