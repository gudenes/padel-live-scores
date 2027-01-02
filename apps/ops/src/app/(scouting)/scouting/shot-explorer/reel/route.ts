import { reviewModel } from './review-model'
import { auth } from '@/lib/auth'
import { canViewReports } from '@/lib/scouting-permissions'
import { videoUuid } from '@/lib/scouting/match-video'
import { reelSource } from '../frames'
import { recording } from '../data'
import type { Rally } from '../catalog'
import { endingLimit, verifiedCamera, type Assets } from '../reel-model'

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
    const source = await reelSource(key)
    if (!source) return denied(404)
    if (source.bytes !== record.bytes || source.points !== record.timeline.length) return denied(409)
    const { raw, mask: png } = await source.load(n)
    if (!verifiedCamera(raw, point)) return denied(409)
    const { first, finish, serve, center, gap, before, after } = raw
    const next = record.timeline.find(t => t.number === n + 1)
    const nextStart = next && (record.document?.rallies as Rally[] | undefined)
      ?.find(r => !r.undone && r.id === next.id)?.start?.time
    const limit = next && !Number.isFinite(nextStart) ? 45 :
      endingLimit(finish, Number(record.duration_seconds), nextStart)
    const mask = 'data:image/png;base64,' + png.toString('base64')
    const body: Assets = { first, finish, serve, center, gap, before, after, mask, bytes: source.bytes, endingLimit: limit,
      reviewModel: reviewModel(user) }
    return Response.json(body, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return denied(503)
  }
}
