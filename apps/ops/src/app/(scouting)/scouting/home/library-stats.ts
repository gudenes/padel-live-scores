import type { Pool } from 'pg'
import { matchDurationMinutes } from '@/lib/scouting/match-duration'
import { savedReport, type SavedSession } from '@/lib/scouting/saved-report'

export type LibraryPeriod = {
  month: string | null
  matches: number
  timed: number
  minutes: number
  files: number
  recordings: number
  seconds: number
  sized: number
  bytes: number
  videoMatches: number
}
export type LibraryStats = { total: LibraryPeriod; months: LibraryPeriod[] }

type Match = { month: string | null; duration: string | null }
type Media = Pick<
  LibraryPeriod,
  'month' | 'files' | 'recordings' | 'seconds' | 'sized' | 'bytes' | 'videoMatches'
>

function empty(month: string | null): LibraryPeriod {
  return {
    month,
    matches: 0,
    timed: 0,
    minutes: 0,
    files: 0,
    recordings: 0,
    seconds: 0,
    sized: 0,
    bytes: 0,
    videoMatches: 0,
  }
}

export function summarizeLibrary(matches: Match[], media: Media[]): LibraryStats {
  const total = empty(null)
  const months = new Map<string | null, LibraryPeriod>()
  function period(key: string | null) {
    if (!months.has(key)) months.set(key, empty(key))
    return months.get(key)!
  }
  for (const match of matches) {
    const minutes = matchDurationMinutes(match.duration)
    for (const row of [total, period(match.month)]) {
      row.matches++
      if (minutes !== null) {
        row.timed++
        row.minutes += minutes
      }
    }
  }
  for (const group of media) {
    for (const row of [total, period(group.month)]) {
      for (const key of ['files', 'recordings', 'seconds', 'sized', 'bytes', 'videoMatches'] as const)
        row[key] += group[key]
    }
  }
  return {
    total,
    months: [...months.values()].sort((a, b) => (a.month ?? 'zz').localeCompare(b.month ?? 'zz')),
  }
}

// Keep the match and video aggregates independent. Alternate recordings consume
// space and contribute runtime, but must never multiply a match's duration.
export async function libraryStats(db: Pick<Pool, 'query'>): Promise<LibraryStats> {
  const matches = await db.query<Match>(`
  select to_char(m.scheduled_at at time zone 'Europe/Madrid','YYYY-MM') as month, m.duration
  from public.operator_video_scouting_sessions s join public.matches m on m.id=s.match_id
  where s.score->>'phase'='finished'
  union all
  select to_char(m.match_date,'YYYY-MM'),null::text
  from public.operator_manual_video_scouting_sessions s join public.operator_manual_scouting_matches m on m.id=s.match_id
  where s.score->>'phase'='finished'`)
  // Legacy scouts have no phase column. Match Detail replays these same sessions.
  const legacy = await db.query<Match & SavedSession>(`
  select to_char(m.scheduled_at at time zone 'Europe/Madrid','YYYY-MM') as month,
     m.duration,a.players,a.document,a.revision,a.updated_at
  from public.operator_scouting_sessions a join public.matches m on m.id=a.match_id
  where not exists(select 1 from public.operator_video_scouting_sessions v where v.match_id=a.match_id)`)
  for (const row of legacy.rows) {
    try {
      if (savedReport(row, 'admin').model.score.phase === 'finished')
        matches.rows.push({ duration: row.duration, month: row.month })
    } catch {
      /* An unreadable legacy session needs review and is not complete. */
    }
  }
  const media = await db.query<Media>(`
 select case when v.match_kind='canonical' then to_char(m.scheduled_at at time zone 'Europe/Madrid','YYYY-MM')
           else to_char(p.match_date,'YYYY-MM') end as month,
   count(*)::int files, count(distinct (v.match_kind,v.match_id))::int as "videoMatches",
   count(*) filter(where v.duration_seconds>0)::int recordings,
   coalesce(sum(v.duration_seconds) filter(where v.duration_seconds>0),0)::float8 seconds,
   count(*) filter(where v.byte_size>0)::int sized,
   coalesce(sum(v.byte_size) filter(where v.byte_size>0),0)::float8 bytes
 from public.match_video_uploads v
 left join public.matches m on v.match_kind='canonical' and v.match_id=m.id
 left join public.operator_manual_scouting_matches p on v.match_kind='manual' and v.match_id=p.id
 where v.status='ready' group by 1`)
  return summarizeLibrary(matches.rows, media.rows)
}
