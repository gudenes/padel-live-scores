import { auth } from '@/lib/auth'
import { canViewReports } from '@/lib/scouting-permissions'
import { intelligenceData } from '@/lib/scouting/intelligence/data'
import { buildPregame } from '@/lib/scouting/intelligence/pregame'
export const dynamic = 'force-dynamic'

// Keep calculated responses only for the lifetime of their source snapshot.
// The intelligence loader replaces the snapshot when any underlying rows change.
type Snapshot = Awaited<ReturnType<typeof intelligenceData>>
type Comparison = { json: string; validUntil: number }
const comparisons = new WeakMap<Snapshot, Map<string, Comparison>>()
const minute = 60_000
const capacity = 64

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!canViewReports((await auth())?.user))
    return Response.json({ error: 'Sign in with scouting access.' }, { status: 401 })
  const { id } = await params,
    year = new URL(request.url).searchParams.get('year') ?? undefined
  if (
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
    (year !== undefined && !/^\d{4}$/.test(year))
  )
    return Response.json({ error: 'Invalid match or year.' }, { status: 400 })
  try {
    const source = await intelligenceData(),
      target = source.history.find((m) => m.id === id && !m.manual)
    if (!target) return Response.json({ error: 'Official match not found.' }, { status: 404 })
    if (
      !target.date ||
      !Number.isFinite(Date.parse(target.date)) ||
      target.playerIds.length !== 4 ||
      target.playerIds.some((id) => !id) ||
      new Set(target.playerIds).size !== 4
    )
      return Response.json(
        { error: 'Pre-game comparison needs four identified players and a scheduled date.' },
        { status: 422 },
      )

    const start = Date.parse(target.date)
    const season = year ?? String(new Date(start).getUTCFullYear())
    const key = id + ':' + season
    let cache = comparisons.get(source)
    if (!cache) {
      cache = new Map()
      comparisons.set(source, cache)
    }
    const now = Date.now()
    let entry = cache.get(key)
    cache.delete(key)
    const hit = entry && entry.validUntil > now
    if (!entry || !hit) {
      // For future matches the historical cutoff moves with the clock.
      const validUntil = now < start ? Math.min(start, now + minute) : Infinity
      entry = { json: JSON.stringify(buildPregame(source, target, season, now)), validUntil }
    }
    cache.set(key, entry)
    if (cache.size > capacity) cache.delete(cache.keys().next().value!)
    return new Response(entry.json, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, no-store',
        'X-Pregame-Cache': hit ? 'hit' : 'miss',
        'X-Pregame-Valid-Ms': String(Math.max(0, Math.min(5 * minute, entry.validUntil - Date.now()))),
      },
    })
  } catch (e) {
    console.error('Pre-game comparison failed', e instanceof Error ? e.message : e)
    return Response.json({ error: 'Pre-game comparison could not be loaded. Please retry.' }, { status: 503 })
  }
}
