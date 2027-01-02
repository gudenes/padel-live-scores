import { reviewModel } from './review-model'
import { auth } from '@/lib/auth'
import { canViewReports } from '@/lib/scouting-permissions'
import { videoUuid } from '@/lib/scouting/match-video'
import { savedLabCamera } from '../lab-tracking'
import { reelSource } from '../frames'
import { recording } from '../data'
import { catalog, type Rally } from '../catalog'
import { endingLimit, fps, verifiedCamera, type Assets } from '../reel-model'

const denied = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } })
export async function GET(req: Request) {
  const user = (await auth())?.user
  if (!user?.id || !canViewReports(user)) return denied(403)
  const q = new URL(req.url).searchParams
  const id = q.get('match') ?? '',
    video = q.get('video') ?? '',
    revision = Number(q.get('revision')),
    n = Number(q.get('point')),
    rally = q.get('rally')
  if (
    !videoUuid.test(id) ||
    !videoUuid.test(video) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Number.isSafeInteger(n) ||
    n < 1 ||
    !rally
  )
    return denied(400)
  try {
    const key = { id, video, revision }
    const record = await recording(key)
    if (!record) return denied(409)
    const point = record.timeline.find((p) => p.id === rally && p.number === n)
    if (!point) return denied(409)
    const rallies = record.document?.rallies as Rally[] | undefined
    const duration = Number(record.duration_seconds)
    const next = record.timeline.find(t => t.number === n + 1)
    const nextStart = next && rallies?.find(r => !r.undone && r.id === next.id)?.start?.time
    const limit = (finish: number) => next && !Number.isFinite(nextStart)
      ? Math.min(45, endingLimit(finish, duration)) : endingLimit(finish, duration, nextStart)
    const reply = (body: Assets) => Response.json({ ...body, reviewModel: reviewModel(user) },
      { headers: { 'Cache-Control': 'private, no-store' } })

    // Never mix a stale track or scoreboard into a new revision. The current
    // canonical report alone can support a full-court cut, even without storage for graphics.
    let unavailable = 404
    try {
      const source = await reelSource(key)
      if (source) {
        unavailable = 409
        if (source.bytes === record.bytes && source.points === record.timeline.length) {
          const { raw, mask: png } = await source.load(n)
          if (verifiedCamera(raw, point)) {
            const { first, finish, serve, center, gap, before, after } = raw
            const mask = 'data:image/png;base64,' + png.toString('base64')
            return reply({ first, finish, serve, center, gap, before, after, mask,
              bytes: source.bytes, endingLimit: limit(finish) })
          }
        }
      }
    } catch {
      unavailable = 503
      console.warn('Could not read the saved Reel package', video, n)
    }
    if (!rallies) return denied(unavailable)
    if (!Number.isSafeInteger(record.bytes) || record.bytes <= 0 || !Number.isFinite(duration)) return denied(409)
    const timed = catalog([point], rallies, duration).find(p => p.id === rally)
    if (!timed) return denied(409)
    const serve = Math.round(timed.start * fps)
    const finish = Math.round(timed.end * fps)
    const tail = limit(finish)
    if (finish <= serve || finish + tail > Math.floor(duration * fps) ||
        timed.items.some(hit => Math.round(hit.time * fps) >= finish + tail)) return denied(409)
    const timing = { fullCourtOnly: true, first: serve - fps, serve, finish,
      bytes: record.bytes, endingLimit: tail } as const
    // A confirmed absence permits video analysis. A failed read does not.
    try {
      const labVision = await savedLabCamera(key, timed, duration, record.players)
      if (labVision) return reply({ ...timing, labVision })
      if (unavailable !== 503) return reply(timing)
    } catch {
      console.warn('Could not verify LabVision tracking', video, n)
    }
    return reply({ ...timing, trackingUnavailable: true })
  } catch {
    return denied(503)
  }
}
