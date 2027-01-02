import { scoutingSession } from '@/lib/scouting/request-session'
import { canScout } from '@/lib/scouting-permissions'
import { intelligenceData } from '@/lib/scouting/intelligence/data'
import { playerExamples } from '../player-examples'

export async function GET() {
  const user = (await scoutingSession())?.user
  if (!user?.id || !canScout(user)) return new Response(null, { status: 403 })
  const data = await intelligenceData()
  return Response.json(playerExamples(data), { headers: { 'Cache-Control': 'private, no-store' } })
}
