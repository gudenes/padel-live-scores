import 'server-only'
import { pgPool } from '@/lib/db'
import { replay, type ScoutDoc } from '@/lib/scouting/model'
import { scoutingDocument } from '../../../../../../../extensions/scouting-video-overlay/match.mjs'
import { catalog, type Rally, type Entry } from './catalog'
import { videoStorageReady } from '@/lib/match-video-storage'
import { access } from 'node:fs/promises'
import { thumbnailInfo, reelSource } from './frames'
import type { SourceKey } from './reel-storage'

// Use the same clock as Video Review. Only an exact processed upload is
// eligible. An alternate broadcast for the same match may have different cuts.
export async function library(): Promise<Entry[]> {
  const { rows } = await pgPool().query<{
    id: string
    video: string
    revision: number
    tournamentId: string | null
    tournament: string | null
    location: string | null
    day: string | null
    round: string
    year: string
    players: Entry['players']
  }>(`select m.id,v.id as video,s.revision,m.tournament_id as "tournamentId",t.name as tournament,t.location,m.round,
 to_char(m.scheduled_at at time zone 'Europe/Madrid','DD Mon') as day,
 extract(year from coalesce(t.starts_at::date,(m.scheduled_at at time zone 'Europe/Madrid')::date))::text as year,s.players
 from match_video_uploads v join operator_video_scouting_sessions s on s.match_id=v.match_id
 join matches m on m.id=s.match_id left join tournaments t on t.id=m.tournament_id
 where v.status='ready' and v.match_kind='canonical' and v.duration_seconds>0
 and s.document#>>'{setup,processedVideoId}'=v.id::text and jsonb_array_length(s.document->'rallies')>0
 order by m.scheduled_at::date desc nulls last,(m.round='Final') desc nulls last,
 v.duration_seconds desc,m.id`)
  return rows
    .filter((r) => r.players.length === 4)
    .map(({ id, video, revision, players, tournamentId, tournament, location, round, year, day }) => {
      const names = players.map((p) => p.name.split(' ').at(-1))
      const teams = names.slice(0, 2).join(' / ') + ' vs ' + names.slice(2).join(' / ')
      return {
        id,
        video,
        revision,
        players: players.map(({ id, name }) => ({ id, name })),
        tournamentId: tournamentId ?? 'unknown-' + year,
        tournament: [
          (tournament || 'Other matches').replace(
            /\b(PREMIER|PADEL|FINALS)\b/g,
            (word) => word[0] + word.slice(1).toLowerCase(),
          ),
          year,
        ]
          .filter(Boolean)
          .join(' · '),
        location: location ?? undefined,
        round: round ?? '',
        label: teams,
        detail: [
          round === 'SemiFinals' ? 'Semifinals' : round === 'Final 3rd place' ? 'Third place' : round,
          day,
        ]
          .filter(Boolean)
          .join(' · '),
      }
    })
}

export async function recording(entry: SourceKey) {
  const { rows } = await pgPool().query(
    `select s.document,v.duration_seconds,v.byte_size,s.players from operator_video_scouting_sessions s
 join match_video_uploads v on v.match_id=s.match_id and v.id::text=s.document#>>'{setup,processedVideoId}'
 where s.match_id=$1 and s.revision=$2 and v.id=$3 and v.match_kind='canonical' and v.status='ready'`,
    [entry.id, entry.revision, entry.video],
  )
  if (!rows.length) return null
  const { document, duration_seconds } = rows[0]
  const timeline = replay(scoutingDocument(document) as ScoutDoc).tracking.timeline
  return { timeline, document, duration_seconds, players: rows[0].players as Entry['players'], bytes: Number(rows[0].byte_size) }
}
export async function loadShots(entry: Entry) {
  const record = await recording(entry)
  if (!record) return null
  const { timeline, document, duration_seconds } = record
  const points = catalog(timeline, document.rallies as Rally[], Number(duration_seconds))
  const first = points[0]
  const thumbnails = first
    ? thumbnailInfo(entry, first.number + '-' + first.items[0].index).catch(() => null)
    : null
  const local = process.env.NODE_ENV === 'development' && !videoStorageReady()
  const available =
    !local ||
    (await access(process.cwd() + '/.next/cache/scouting-video/' + entry.video).then(
      () => true,
      () => false,
    ))
  // A storage outage must never hide the scouting report.
  const source = available
    ? await reelSource(entry).catch(() => {
        console.warn('Shot Explorer could not check reel availability', entry.video)
        return null
      })
    : null
  const canCreate = source?.bytes === record.bytes && source.points === timeline.length
  const publication = await thumbnails
  return {
    points,
    frames: publication !== null,
    automatic: publication === 'automatic',
    canCreate,
    picks: Array.isArray(publication) ? publication : [],
    available,
  }
}
