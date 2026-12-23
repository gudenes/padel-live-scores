import { auth } from '@/lib/auth'
import { canViewReports } from '@/lib/scouting-permissions'
import { videoUuid } from '@/lib/scouting/match-video'
import { frame } from '../frames'
export async function GET(req: Request) {
  const user = (await auth())?.user
  if (!user?.id || !canViewReports(user)) return new Response(null, { status: 403 })
  const params = new URL(req.url).searchParams
  const video = params.get('video') ?? '',
    revision = Number(params.get('revision')),
    key = params.get('key') ?? ''
  if (
    !videoUuid.test(video) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !/^\d{1,5}-(?:\d{1,4}|cover)$/.test(key)
  )
    return new Response(null, { status: 400 })
  try {
    const jpeg = await frame(video, revision, key)
    return new Response(new Uint8Array(jpeg), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}
