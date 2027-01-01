import 'server-only'
import { selectEditions } from '../approved-match-details'
import { trackingLookup } from './guide-pilot'
import { pgPool } from '@/lib/db'
import { convertSession, type Person, type Match, type SessionRow } from './model'
import { cache, type Projections, type Snapshot } from './cache'
import { directory } from './directory'
import { reviewedSeasonRow, seasonCredits } from './reviewed-season'
import { currentSeason } from './season'
import { DEFAULT_METHODOLOGY } from '../methodology'

export type HistoryMatch = {
  tournamentCountry?: string | null
  tournamentStart?: string | null
  tournamentEnd?: string | null
  tiebreaks?: Record<string, string> | null
  countries?: (string | null)[]
  duration?: string | null
  court?: string | null
  id: string
  manual: boolean
  date: string | null
  tournament: string
  tournamentId: string | null
  level: string | null
  round: string | null
  status: string
  winner: number | null
  playerIds: (string | null)[]
  names: string[]
  score: string
  scouted: boolean
  scoutingStatus?: 'in-progress' | 'complete'
}

export function intelligenceData(): Promise<Snapshot> {
  const now = Date.now()
  if (cache.current && now < cache.freshUntil) {
    // Refresh in the background near expiry without extending the freshness limit.
    if (cache.freshUntil - now < 60000 && !cache.pending) void refresh().catch(() => {})
    return Promise.resolve(cache.current)
  }
  return refresh()
}

// A table's visible row versions change on insert, update and delete. Only
// compare this inexpensive hint inside one running process. Never use it to
// determine permissions. Rebuild at least hourly even if the hint agrees.
const inputs = [
  'players',
  'player_birthplaces',
  'birthplace_municipalities',
  'matches',
  'sets',
  'tournaments',
  'operator_manual_scouting_matches',
  'operator_video_scouting_sessions',
  'operator_manual_video_scouting_sessions',
  'operator_scouting_sessions',
] as const
const stampSQL =
  inputs
    .map(
      (table) =>
        `select '${table}' as relation, count(*) as n,
   bit_xor(hashtextextended(tableoid::text || '/' || ctid::text || '/' || xmin::text,0)) as version
   from public.${table}`,
    )
    .join(' union all ') + ' order by relation'

async function updatedSnapshot() {
  // Read before loading the data, so a concurrent edit always changes the
  // next check. On older PostgreSQL versions use the normal refresh path.
  const stamp = await pgPool()
    .query(stampSQL)
    .then((r) => JSON.stringify(r.rows))
    .catch((error) => {
      if (error.code !== '42883' && error.code !== '42703') throw error
      return undefined
    })
  if (stamp && stamp === cache.stamp && cache.current && Date.now() < (cache.reloadAt ?? 0)) {
    return cache.current
  }
  const { data, projections, retryRelease } = await load(cache.projections)
  directory(data, currentSeason(), false)
  cache.current = data
  cache.projections = projections
  cache.stamp = retryRelease ? undefined : stamp
  cache.reloadAt = Date.now() + 3600000
  return data
}

function refresh(): Promise<Snapshot> {
  if (cache.pending) return cache.pending
  const generation = cache.generation
  cache.pending = updatedSnapshot()
    .then((data) => {
      cache.freshUntil = generation === cache.generation ? Date.now() + 300000 : 0
      return data
    })
    .finally(() => {
      cache.pending = undefined
    })
  return cache.pending
}

// Some finished matches have a recorded start but no scheduled time.
// Keep season membership identical for the directory, history and both scout sources.
const officialDateSQL = "coalesce(m.scheduled_at, case when m.status = 'finished' then m.started_at end)::text"

// A revision and its roster determine the scoring projection. Exclude the
// large document from the database response when we already have that version.
// The new map drops deleted sessions and respects video-over-admin precedence.
const sessionsSQL = `with sessions as (
select v.match_id,v.document,v.players,v.revision,v.updated_at,v.write_id::text as write_id,'video' as source,false as manual,${officialDateSQL} as date,t.name as tournament,m.round,null::jsonb as roster from operator_video_scouting_sessions v join matches m on m.id=v.match_id left join tournaments t on t.id=m.tournament_id
 union all select v.match_id,v.document,v.players,v.revision,v.updated_at,null::text,'video',true,m.match_date::text,m.tournament_label,null,m.players from operator_manual_video_scouting_sessions v join operator_manual_scouting_matches m on m.id=v.match_id
 union all select v.match_id,v.document,v.players,v.revision,v.updated_at,null::text,'admin',false,${officialDateSQL},t.name,m.round,null from operator_scouting_sessions v join matches m on m.id=v.match_id left join tournaments t on t.id=m.tournament_id where not exists(select 1 from operator_video_scouting_sessions x where x.match_id=v.match_id)
), keyed as (
 select *, jsonb_build_array($2::text, source, manual, match_id, revision, updated_at, write_id, players, roster)::text as version
 from sessions
)
select version, match_id, players, revision, updated_at, write_id, source, manual, date, tournament, round, roster,
 case when version=any($1::text[]) then null else document end as document
from keyed`

async function load(previous: Projections) {
  const db = pgPool()
  // One directory read at a time leaves connections available for sign-in
  // and worker polling, including while two releases overlap.
  const profiles = await db.query<Person>(
    `select p.id,coalesce(nullif(p.display_name,''),p.name) as name,p.country,p.ranking,p.avatar_url,p.category,p.hand,p.side,p.height,p.birthplace,p.birthdate::text,p.profile_url,n.status as birth_status,n.reason as birth_reason,m.name as birth_municipality,m.country_code as birth_country,case when m.id is not null then m.country_code || ':' || m.region_code end as birth_region from players p left join player_birthplaces n on n.player_id=p.id and n.raw_birthplace is not distinct from p.birthplace left join birthplace_municipalities m on m.id=n.municipality_id order by p.ranking nulls last,name,p.id`,
  )
  const sessions = await db.query<SessionRow & { version: string }>(sessionsSQL, [
    [...previous.keys()],
    DEFAULT_METHODOLOGY,
  ])
  const official =
    await db.query<HistoryMatch>(`select m.id,false as manual,${officialDateSQL} as date,coalesce(t.name,'Tournament match') as tournament,m.tournament_id as "tournamentId",t.country as "tournamentCountry",
 t.starts_at::date::text as "tournamentStart",t.ends_at::date::text as "tournamentEnd",t.level,m.round,m.status,m.duration,m.court,m.winner_pair as winner,
 array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id] as "playerIds",
 array[m.pair1_player1_name,m.pair1_player2_name,m.pair2_player1_name,m.pair2_player2_name] as names,
 coalesce(result.score,'') as score,result.tiebreaks
 from matches m left join tournaments t on t.id=m.tournament_id
 cross join lateral (
   select string_agg(s.pair1_games::text||'–'||s.pair2_games::text,'  ' order by s.set_number) as score,
     json_object_agg(s.set_number,substring(s.set_score from '[(]([0-9]+)[)]'))
       filter (where s.set_score like '%(%' and s.set_number is not null) as tiebreaks
   from sets s where s.match_id=m.id and s.pair1_games is not null and s.pair2_games is not null
 ) result`)
  const privateMatches = await db.query(
    `select id,match_date::text as date,tournament_label as tournament,players from operator_manual_scouting_matches`,
  )
  const people = profiles.rows,
    rows = sessions.rows,
    history = official.rows,
    manual = privateMatches.rows
  const map = new Map(people.map((p) => [p.id, p])),
    matches: Match[] = []
  // An unavailable reviewed release must not hide other players or leave
  // the next refresh pinned to a snapshot missing an eligible match.
  let retryRelease = await selectEditions(rows)
  for(const row of rows) if(row.edition) row.version += ':' + row.edition
  const released = new Set<string>(seasonCredits.map(r => r.match))
  try {
    const { officeMatchIds } = await import('../office-publication')
    for (const id of await officeMatchIds()) released.add(id)
  } catch { retryRelease = true }
  for (const id of released) {
    try {
      const reviewed = await reviewedSeasonRow(id, history, rows)
      if (reviewed) rows.push(reviewed)
      else if (history.some(m => m.id === id && !m.manual) &&
        !rows.some(r => r.match_id === id && !r.manual)) retryRelease = true
    } catch {
      retryRelease = true
    }
  }
  const projections: Projections = new Map()
  const tracking = await trackingLookup()
  let excluded = retryRelease ? 1 : 0
  if (!tracking && process.env.NODE_ENV === 'production') retryRelease = true
  for (const row of rows) {
    try {
      const projection = previous.has(row.version)
        ? previous.get(row.version)!
        : convertSession(row, new Map())
      projections.set(row.version, projection)
      if (!projection) continue
      // Refresh names, rankings and match metadata independently of scoring.
      const players = projection.players.map((p) => {
        const current = map.get(p.id)
        if (current) return current
        map.set(p.id, p)
        people.push(p)
        return p
      })
      matches.push({
        ...projection,
        guideTracking: row.edition ? undefined : tracking?.(projection,row.updated_at),
        players,
        date: row.date,
        tournament: row.tournament || 'Private match',
        round: row.round,
      })
    } catch {
      excluded++
    }
  }
  const scouted = new Map(matches.map((m) => [`${m.manual ? 'manual' : 'canonical'}:${m.id}`, m]))
  const started = new Set(rows.map((r) => `${r.manual ? 'manual' : 'canonical'}:${r.match_id}`))
  for (const m of history) {
    m.countries = m.playerIds.map((id) => map.get(id ?? '')?.country ?? null)
    const key = `canonical:${m.id}`
    m.scouted = scouted.has(key)
    m.scoutingStatus = scouted.get(key)?.winner ? 'complete' : started.has(key) ? 'in-progress' : undefined
    m.names = m.playerIds.map((id, i) => map.get(id ?? '')?.name || m.names[i] || 'Player to be confirmed')
  }
  for (const row of manual) {
    const m = scouted.get(`manual:${row.id}`),
      roster = row.players as Array<{ id: string; existingPlayerId?: string; name: string }>
    history.push({
      id: row.id,
      manual: true,
      date: row.date,
      tournament: row.tournament || 'Private match',
      tournamentId: null,
      level: null,
      round: null,
      status: m?.winner ? 'finished' : m ? 'in progress' : '',
      playerIds: roster.map((p) => p.existingPlayerId ?? p.id),
      names: roster.map((p) => map.get(p.existingPlayerId ?? p.id)?.name ?? p.name),
      winner: m?.winner === 'a' ? 1 : m?.winner === 'b' ? 2 : null,
      score: m?.score ?? '',
      scouted: !!m,
      scoutingStatus: m?.winner ? 'complete' : started.has(`manual:${row.id}`) ? 'in-progress' : undefined,
    })
  }

  history.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  matches.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return { data: { people, matches, history, excluded }, projections, retryRelease }
}
