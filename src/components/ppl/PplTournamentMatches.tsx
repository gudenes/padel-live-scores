'use client'
import { needsLightPplCrest } from '@/lib/ppl-crest'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslations } from 'next-intl'
import Avatar from '@/components/Avatar'
import { MatchCard } from '@/components/MatchCard'
import MatchCardSkeleton from '@/components/skeletons/MatchCardSkeleton'
import { CHUNKY } from '@/components/home/shared'
import { supabase } from '@/lib/supabase'
import { withTimeout } from '@/lib/with-timeout'
import { groupPplTournamentTies, pplConfrontationScore, type PplTournamentMatch, type PplTournamentTie, type PplTournamentConfrontation } from '@/lib/ppl-tournament-ties'
import daily from '@/components/world-cup/WorldCupDaily.module.css'
import cup from '@/components/world-cup/WorldCupMatches.module.css'
import modal from '@/components/world-cup/WorldCupTeam.module.css'
import styles from './PplCrest.module.css'

export default function PplTournamentMatches({ tournamentId, matches, category, genderColor, locale, userTz, level }: {
  tournamentId: string; matches: PplTournamentMatch[]; category: string; genderColor: string; locale: string; userTz: string; level: string
}) {
  const t = useTranslations('ppl')
  const labels = useTranslations('competitionLabels')
  const world = useTranslations('worldCup')
  const [state, setState] = useState<{ tournamentId: string; ties: PplTournamentTie[]; error: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const marker = useRef('')
  useEffect(() => {
    let active = true
    async function load() {
      const ties: PplTournamentTie[] = []
      for (let from = 0; ; from += 500) {
        const result = await withTimeout(Promise.resolve(supabase.from('league_ties').select('id,tournament_id,home:team_seasons!home_team_season_id(team:teams(id,name,crest_url)),away:team_seasons!away_team_season_id(team:teams(id,name,crest_url))').eq('tournament_id', tournamentId).order('id').range(from, from + 499)), 10000, 'ppl:tournament-ties')
        if (result.error) throw result.error
        const rows = (result.data ?? []) as unknown as PplTournamentTie[]
        ties.push(...rows)
        if (rows.length < 500) break
      }
      if (active) setState({ tournamentId, ties, error: false })
    }
    void load().catch(() => { if (active) setState({ tournamentId, ties: [], error: true }) })
    return () => { active = false }
  }, [tournamentId, attempt])
  useEffect(() => {
    if (!selected) return
    const target = opener.current
    const pop = () => setSelected(null)
    window.addEventListener('popstate', pop)
    return () => { window.removeEventListener('popstate', pop); target?.focus() }
  }, [selected])
  const ready = state?.tournamentId === tournamentId
  if (!ready) return <MatchCardSkeleton />
  if (state.error) return <p role="alert" className={modal.note}>{t('dialogError')} <button type="button" className={cup.flagButton} onClick={() => { setState(null); setAttempt(n => n + 1) }}>{t('dialogRetry')}</button></p>
  const { confrontations, unassigned } = groupPplTournamentTies(matches, state.ties, tournamentId, category)
  const selectedTie = confrontations.find(tie => tie.key === selected)
  function close() {
    if (window.history.state?.pplTournamentDialog === marker.current) window.history.back()
    else setSelected(null)
  }
  return <>
    {confrontations.length === 0 && unassigned.length === 0 && <p className={modal.note}>{t('dialogNoMatches')}</p>}
    {confrontations.map(tie => {
      const score = pplConfrontationScore(tie.matches)
      const live = tie.matches.some(m => ['live', 'on_court'].includes(m.status))
      const finished = tie.matches.every(m => ['finished', 'ended', 'retired', 'walkover'].includes(m.status))
      return <section key={tie.key} className={daily.confrontation} style={{ borderLeftColor: genderColor }}>
        <button type="button" className={daily.row} aria-haspopup="dialog" aria-label={`${tie.home.name} vs ${tie.away.name}`} onClick={event => {
          opener.current = event.currentTarget
          marker.current = `ppl-tie-${Date.now()}`
          window.history.pushState({ ...window.history.state, pplTournamentDialog: marker.current }, '', window.location.href)
          setSelected(tie.key)
        }}>
          <span className={daily.teams}>
            <span className={daily.country}><Avatar className={`${styles.crest} ${needsLightPplCrest(tie.home.name) ? styles.light : ''}`} src={tie.home.crest_url} alt="" size={28} fallback={tie.home.name.slice(0,2)} unoptimized /><b>{tie.home.name}</b></span>
            <strong className={daily.score} style={{ clipPath: CHUNKY.badge }}>{score ? `${score[0]} - ${score[1]}` : 'vs'}</strong>
            <span className={daily.country}><Avatar className={`${styles.crest} ${needsLightPplCrest(tie.away.name) ? styles.light : ''}`} src={tie.away.crest_url} alt="" size={28} fallback={tie.away.name.slice(0,2)} unoptimized /><b>{tie.away.name}</b></span>
          </span>
          <span className={daily.meta}><small>{live ? world('liveTie') : finished ? world('finishedTie') : tie.matches[0].scheduled_at ? new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: userTz }).format(new Date(tie.matches[0].scheduled_at)) : labels('upNext')} · {labels('matchCount', { count: tie.matches.length })}</small><span aria-hidden="true">+</span></span>
        </button>
      </section>
    })}
    {unassigned.map(match => <MatchCard key={match.id} match={match} genderColor={genderColor} locale={locale} userTz={userTz} tournamentLevel={level} />)}
    {selectedTie && <TieDialog key={selectedTie.key} tie={selectedTie} onClose={close} genderColor={genderColor} locale={locale} userTz={userTz} level={level} />}
  </>
}

function TieDialog({ tie, onClose, genderColor, locale, userTz, level }: {
  tie: PplTournamentConfrontation; onClose: () => void; genderColor: string; locale: string; userTz: string; level: string
}) {
  const t = useTranslations('ppl')
  const labels = useTranslations('competitionLabels')
  const title = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current
    const previous = document.body.style.overflow
    el?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { el?.close(); document.body.style.overflow = previous }
  }, [])
  return createPortal(<dialog ref={dialog} className={modal.dialog} aria-labelledby={title} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className={modal.content}>
      <header className={modal.header}><div><small>{t('dialogMatches')}</small><h2 id={title} style={{ overflowWrap: 'anywhere' }}>{tie.home.name} vs {tie.away.name}</h2></div><button type="button" onClick={onClose} aria-label={t('dialogClose')}>×</button></header>
      <div className={modal.matches}>{tie.matches.map(match => <section key={match.id}>
        {match.pair1_player1 && match.pair1_player2 && match.pair2_player1 && match.pair2_player2 ? <>
          {(match.sets ?? []).some(s => s.set_number === 3 && Math.max(s.pair1_games, s.pair2_games) >= 10) && <p className={modal.note}>{labels('matchTiebreak')}</p>}
          <MatchCard match={match} genderColor={genderColor} locale={locale} userTz={userTz} tournamentLevel={level} />
        </> : <p className={modal.note}>{t('dialogPairsPending')}</p>}
      </section>)}</div>
    </div>
  </dialog>, document.body)
}
