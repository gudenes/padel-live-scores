import { auth } from '@/lib/auth'
import { canViewReports } from '@/lib/scouting-permissions'
import { videoUuid } from '@/lib/scouting/match-video'
import { frameKey } from '../thumbnail-storage'
import { frame } from '../frames'
export async function GET(req: Request) {
  const user = (await auth())?.user
  if (!user?.id || !canViewReports(user)) return new Response(null, { status: 403 })
  const params = new URL(req.url).searchParams
  const video = params.get('video') ?? '',
    revision = Number(params.get('revision')),
    key = params.get('key') ?? ''
  if (!videoUuid.test(video) || !Number.isSafeInteger(revision) || revision < 1 || !frameKey.test(key))
    return new Response(null, { status: 400 })
  try {
    const automatic = params.get('auto') === '1' && process.env.NODE_ENV === 'production'
    const { data, type } = automatic
      ? {
          data: await (await import('../automatic')).automaticFrame(video, revision, key),
          type: 'image/avif',
        }
      : await frame(video, revision, key)
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}
