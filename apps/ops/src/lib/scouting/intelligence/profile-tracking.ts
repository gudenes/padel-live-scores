import 'server-only'
import { gunzipSync } from 'node:zlib'
import { pgPool } from '@/lib/db'
import { movementVersion, reportStore, localReportDir } from '@/lib/lab-vision/movement-publication'
import type { Match } from './model'
import type { Movement } from './profile-analysis'

// Same source video and full-run precedence as the match detail movement endpoint.
const sql = `select s.match_id,s.revision,j.id,j.updated_at,j.video_id,j.result
from operator_video_scouting_sessions s
join match_video_uploads v on v.match_id=s.match_id and v.match_kind='canonical' and v.status='ready'
 and s.document#>>'{setup,processedVideoId}'=v.id::text
join lateral (
  select id,updated_at,video_id,jsonb_build_object('viewer', jsonb_build_object(
   'prefix',result#>>'{viewer,prefix}')) as result, result#>>'{viewer,manifest,movement,version}' as movement
  from lab_vision_jobs where video_id=v.id and status='complete' and result->'viewer' is not null
  order by (setup->>'analysisSeconds')::numeric desc,updated_at desc limit 1
) j on j.movement='1'
where s.match_id=any($1::uuid[])`
type Row = Parameters<typeof movementVersion>[0] & { match_id: string; revision: number }
type Entry = { id: string; movement: Movement } | null
const cache = new WeakMap<Match, { until: number; version: string; players: Entry[] }>()
export async function publishedMovement(matches: Match[], player: string) {
  const values = new Map<string, Movement>()
  let partial = false
  const videos = new Map(
    matches.filter((m) => m.video && !m.manual && m.sessionRevision != null).map((m) => [m.id, m]),
  )
  if (!videos.size) return { values, partial }
  const { rows } = await pgPool().query<Row>(sql, [[...videos.keys()]])
  if (!rows.length) return { values, partial }
  const store = reportStore(process.env.NODE_ENV === 'development' ? localReportDir() : undefined)
  const signal = AbortSignal.timeout(6000)
  try {
    for (let i = 0; i < rows.length; i += 4) {
      await Promise.all(
        rows.slice(i, i + 4).map(async (job) => {
          const m = videos.get(job.match_id)
          if (!m || m.sessionRevision !== job.revision) {
            partial = true
            return
          }
          const version = movementVersion(job, job.revision)
          let entry = cache.get(m)
          try {
            if (!entry || entry.version !== version || entry.until <= Date.now()) {
              if (signal.aborted) {
                partial = true
                return
              }
              const bytes = await store.read(version, 'profile-v1', signal)
              if (!bytes) {
                partial = true
                return
              }
              const saved = JSON.parse(gunzipSync(bytes, { maxOutputLength: 8_000_000 }).toString())
              if (saved.version !== version || !Array.isArray(saved.players) || saved.players.length !== 4) {
                partial = true
                return
              }
              entry = { version, players: saved.players, until: Date.now() + 60_000 }
              cache.set(m, entry)
            }
            const slot = m.players.findIndex((p) => p.id === player)
            const item = entry.players[slot]
            if (item?.id === player && item.movement?.heat) values.set(m.id, item.movement)
            else partial = true
          } catch {
            partial = true
          }
        }),
      )
    }
  } finally {
    store.close()
  }
  return { values, partial }
}
