import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchMatchesHiddenTiers, tierExclusionFilter } from './tier-visibility'

type LiveMatch = {
  status: string
  scheduled_at?: string | null
  started_at?: string | null
  tournament: { ends_at: string | null } | null
}

/** Ignore provider statuses left live after a match or event has expired. */
export function isCurrentLiveMatch(match: LiveMatch, now = Date.now()): boolean {
  if (!['live', 'on_court'].includes(match.status) || !match.tournament) return false
  const day = 86_400_000
  const end = Date.parse(match.tournament.ends_at ?? '')
  // Event boundaries are calendar dates; allow the last day and overnight play.
  if (Number.isFinite(end) && now >= end + 2 * day) return false
  const start = Date.parse(match.started_at ?? match.scheduled_at ?? '')
  return !Number.isFinite(start) || now < start + day
}

export async function fetchCurrentLiveCount(supabase: SupabaseClient, now = Date.now()): Promise<number> {
  const tierFilter = tierExclusionFilter(await fetchMatchesHiddenTiers(supabase))
  let query = supabase.from('matches')
    .select('status,scheduled_at,started_at,tournament:tournaments!inner(ends_at,level)')
    .in('status', ['live', 'on_court'])
  if (tierFilter) query = query.or(tierFilter, { referencedTable: 'tournament' })
  const { data, error } = await query
  if (error) throw error
  return ((data ?? []) as unknown as LiveMatch[]).filter(match => isCurrentLiveMatch(match, now)).length
}
