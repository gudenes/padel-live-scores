'use client'
import { needsLightPplCrest } from '@/lib/ppl-crest'
import crestStyles from '@/components/ppl/PplCrest.module.css'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { resolvePplPairTeam, type PplTeamIdentity, type PplSeasonIdentity } from '@/lib/ppl-team-identity'
import { PplTeamTrigger } from './PplTeamDialog'
import Avatar from '@/components/Avatar'

/** Uses the recorded match and tie, never the players' current memberships. */
export default function PplMatchPair({ matchId, pair, variant = 'inline' }: { matchId: string; pair: 1 | 2; variant?: 'inline' | 'champion' }) {
  const [result, setResult] = useState<{ matchId: string; pair: 1 | 2; selection: ReturnType<typeof resolvePplPairTeam> } | null>(null)
  const selection = result?.matchId === matchId && result.pair === pair ? result.selection : null
  useEffect(() => {
    let active = true
    ;(async () => {
      const m = await supabase.from('matches').select('id,tie_id,tournament_id,tournament:tournaments(id,level)').eq('id',matchId).maybeSingle()
      if (m.error) throw m.error
      const row = m.data as unknown as { tie_id: string | null; tournament_id: string; tournament: { id: string; level: string | null } | null } | null
      if (!row?.tie_id || !row.tournament || !['ppl','ppl_ii'].includes(row.tournament.level ?? '')) return
      const tie = await supabase.from('league_ties').select('tournament_id,home_team_season_id,away_team_season_id').eq('id',row.tie_id).maybeSingle()
      if (tie.error) throw tie.error
      if (!tie.data) return
      const seasons = await supabase.from('team_seasons').select('id,team_id,league,season_year').in('id',[tie.data.home_team_season_id,tie.data.away_team_season_id])
      if (seasons.error) throw seasons.error
      const seasonRows = (seasons.data ?? []) as PplSeasonIdentity[]
      const teams = await supabase.from('teams').select('id,source,external_id,name,crest_url').in('id',seasonRows.map(s => s.team_id))
      if (teams.error) throw teams.error
      const resolved = resolvePplPairTeam({pair,tournamentId:row.tournament_id,level:row.tournament.level,tie:tie.data,seasons:seasonRows,teams:(teams.data ?? []) as PplTeamIdentity[]})
      if (active) setResult({ matchId, pair, selection: resolved })
    })().catch(error => { if (active) console.warn('PPL team unavailable',error) })
    return () => { active = false }
  }, [matchId,pair])
  if (!selection) return null
  return <PplTeamTrigger selection={{teamId:selection.team.id,seasonId:selection.season.id,level:selection.level,initialView:'matches'}} style={{display:'inline-flex',alignItems:'center',gap:variant === 'champion' ? 10 : 5,minHeight:variant === 'champion' ? 44 : 32,color:'#fff',fontSize:variant === 'champion' ? 20 : 11,fontWeight:variant === 'champion' ? 800 : 600,lineHeight:1.2,maxWidth:'100%',marginBottom:variant === 'champion' ? 8 : 0,background:'transparent',border:0,cursor:'pointer'}}>
    <Avatar className={`${crestStyles.crest} ${needsLightPplCrest(selection.team.name) ? crestStyles.light : ''}`} src={selection.team.crest_url} alt="" size={variant === 'champion' ? 36 : 16} unoptimized /><span style={{overflowWrap:'anywhere'}}>{selection.team.name}</span> <span aria-hidden="true">›</span>
  </PplTeamTrigger>
}
