// GET /api/player/[id]/next-enrollment
//
// Tier-3 fallback for the player profile "next appointment" strip: the next
// tournament the player is ENROLLED in (padelgod entry lists), used only when
// they have no scheduled match and no matches-derived upcoming tournament.
//
// Select the latest scrape per tournament/category before matching a player.

import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase'
import {
  resolveNextEnrollment,
  type EntrySnapshotRow,
  type UpcomingTournament,
} from '@/lib/next-enrollment-resolver'

export const runtime = 'nodejs'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = createServiceClient()

  const { data: player, error: playerErr } = await supabase
    .from('players')
    .select('fip_id, normalized_name')
    .eq('id', id)
    .maybeSingle()
  if (playerErr) {
    return NextResponse.json({ error: `players read: ${playerErr.message}` }, { status: 500 })
  }
  const fipId = (player?.fip_id as string | null) ?? null
  const normalizedName = (player?.normalized_name as string | null) ?? null
  if (!fipId && !normalizedName) return jsonNoCache({ enrollment: null })

  const now = new Date()
  const { data: snaps, error: snapErr } = await supabase.rpc('latest_player_entries', {
    p_fip_id: fipId,
    p_normalized_name: normalizedName,
    p_now: now.toISOString(),
  })
  if (snapErr) {
    console.error('latest_player_entries failed', snapErr.code)
    return NextResponse.json({ error: 'Enrollment unavailable' }, { status: 500 })
  }
  if (!snaps?.length) return jsonNoCache({ enrollment: null })

  const tournamentIds = [...new Set((snaps as EntrySnapshotRow[]).map(row => row.tournament_id))]
  const { data: tournaments, error: tourErr } = await supabase
    .from('tournaments')
    .select('id, name, level, starts_at, ends_at')
    .in('id', tournamentIds)
  if (tourErr) {
    return NextResponse.json({ error: 'Tournament lookup failed' }, { status: 500 })
  }

  const enrollment = resolveNextEnrollment({
    player: { fipId, normalizedName },
    snapshots: (snaps ?? []) as EntrySnapshotRow[],
    tournaments: (tournaments ?? []) as UpcomingTournament[],
    now,
  })

  return jsonNoCache({ enrollment })
}

function jsonNoCache(body: unknown): NextResponse {
  return NextResponse.json(body, {
    headers: { 'Cache-Control': 'private, max-age=300' },
  })
}
