import 'server-only'
import { pgPool } from '@/lib/db'
import { resolveShotMapInput } from '@/lib/lab-vision/prepare-shot-map'
import { currentPublishedShotMap, type ShotMapPublication } from '@/lib/lab-vision/shot-map-publication'
import { shots, type Shot } from '../shots'
import type { Match } from './model'

export type ProfileLocation = {
  match: string
  manual: boolean
  point: string
  shot: Shot
  x: number
  y: number
}
export type Located = ProfileLocation & { player: string; touch?: number }
type Publication = {
  id: string
  revision: number
  video_id: string
  match_id: string
  match_kind: 'manual' | 'canonical'
  result: { shotMap: ShotMapPublication }
  players: { id: string }[]
  document: unknown
  annotations: unknown[]
  reviewed: unknown
}

// Read one published map per match. Never download or rebuild tracking in the profile.
const sql = `with latest as (
 select distinct on (v.match_kind,v.match_id) v.match_kind,v.match_id,v.calibration_setup,
   j.video_id,j.id,j.setup,j.result
 from lab_vision_jobs j join match_video_uploads v on v.id=j.video_id
 where v.status='ready' and j.status='complete'
 and ((v.match_kind='canonical' and v.match_id=any($1::uuid[]))
    or (v.match_kind='manual' and v.match_id=any($2::uuid[])))
 and j.result #>> '{shotMap,status}'='ready'
 order by v.match_kind,v.match_id,j.updated_at desc,j.id desc
)
select j.match_kind,j.match_id,j.calibration_setup,j.video_id,j.id,j.setup,
 coalesce(s.revision,m.revision) revision,coalesce(s.players,m.players) players,coalesce(s.document,m.document) document,
 jsonb_build_object('viewer',j.result->'viewer','shotMap',
  jsonb_set(j.result->'shotMap','{data,events}',coalesce((
    select jsonb_agg(jsonb_build_object('playerId',e->'playerId','shotType',e->'shotType',
      'touchIndex',e->'touchIndex','normalizedM',e->'normalizedM','rallyId',e->'rallyId','status',e->'status'))
    from jsonb_array_elements(j.result #> '{shotMap,data,events}') e
    where e->>'status'='provisional' and e->>'shotType' not in ('unknown','serve')
      and e->>'reason' is null and e->'normalizedM' is not null
  ),'[]'::jsonb))) result,
 coalesce((select jsonb_agg(a.payload order by a.created_at,a.id) from lab_vision_annotations a where a.job_id=j.id),'[]'::jsonb) annotations,
 (select payload from lab_vision_annotation_alignments where job_id=j.id) reviewed
from latest j
left join operator_video_scouting_sessions s on j.match_kind='canonical' and s.match_id=j.match_id
left join operator_manual_video_scouting_sessions m on j.match_kind='manual' and m.match_id=j.match_id`

const cache = new WeakMap<Match, { until: number; locations: Located[] }>()

function positions(row: Publication, match: Match): Located[] {
  if (match.sessionRevision != null && match.sessionRevision !== row.revision) return []
  if (!row.document || row.players?.length !== 4) return []
  const source = { matchId: row.match_id, players: row.players, originalDocument: row.document }
  const input = resolveShotMapInput(row, row.match_id, source, row.annotations, row.reviewed)
  const map = input && currentPublishedShotMap(row.result.shotMap, input)
  if (!map) return []
  const rallyIds = new Set(match.points.map((p) => p.id))
  const result: Located[] = []
  for (const event of map.events) {
    const xy = event.normalizedM
    if (
      event.status !== 'provisional' ||
      event.reason ||
      !xy ||
      xy.length !== 2 ||
      !xy.every(Number.isFinite) ||
      !rallyIds.has(event.rallyId) ||
      event.shotType === 'serve'
    )
      continue
    const [x, y] = xy
    if (x < 0 || x > 10 || y < 0 || y > 10) continue
    const slot = row.players.findIndex((p) => p.id === event.playerId)
    if (slot < 0 || match.players[slot]?.id !== event.playerId) continue
    if (!Object.hasOwn(shots, event.shotType)) continue
    result.push({
      player: event.playerId,
      touch: event.touchIndex ?? undefined,
      match: match.id,
      manual: match.manual,
      point: event.rallyId,
      shot: event.shotType as Shot,
      x,
      y,
    })
  }
  return result
}

export async function publishedContacts(selected: Match[], id: string) {
  const videos = selected.filter((m) => m.video && m.players.some((p) => p.id === id))
  const now = Date.now()
  const missing = videos.filter((m) => (cache.get(m)?.until ?? 0) <= now)
  if (missing.length) {
    const { rows } = await pgPool().query<Publication>(
      sql,
      [false, true].map((manual) => missing.filter((m) => m.manual === manual).map((m) => m.id)),
    )
    for (const match of missing) {
      const row = rows.find((r) => r.match_id === match.id && (r.match_kind === 'manual') === match.manual)
      cache.set(match, { until: now + 60000, locations: row ? positions(row, match) : [] })
    }
  }
  return videos.flatMap((video) => cache.get(video)?.locations ?? [])
}

export async function profileLocations(selected: Match[], id: string) {
  const locations: ProfileLocation[] = []
  for (const { player, match, manual, point, shot, x, y } of await publishedContacts(selected, id)) {
    if (player !== id) continue
    locations.push({ match, manual, point, x, y, shot })
  }
  return { locations }
}
