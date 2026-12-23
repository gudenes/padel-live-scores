import { auth } from '@/lib/auth'
import { canViewReports } from '@/lib/scouting-permissions'
import { videoUuid } from '@/lib/scouting/match-video'
import { reelSource } from '../frames'
import { recording } from '../data'
import { verifiedCamera, type Assets } from '../reel-model'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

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
    const source = await reelSource(key)
    if (!source) return denied(404)
    const record = await recording(key)
    if (!record || source.bytes !== record.bytes) return denied(409)
    const point = record.timeline.find((p) => p.id === rally && p.number === n)
    if (!point) return denied(409)
    const raw = JSON.parse(await readFile(path.join(source.directory, n + '.json'), 'utf8'))
    if (!verifiedCamera(raw, point)) return denied(409)
    const { first, finish, serve, center, gap, before, after } = raw
    const mask =
      'data:image/png;base64,' + (await readFile(path.join(source.directory, 'mask.png'), 'base64'))
    const body: Assets = { first, finish, serve, center, gap, before, after, mask, bytes: source.bytes }
    return Response.json(body, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return denied(503)
  }
}
