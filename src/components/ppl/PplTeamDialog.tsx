'use client'
import { needsLightPplCrest } from '@/lib/ppl-crest'
import crestStyles from '@/components/ppl/PplCrest.module.css'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocale, useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import Avatar from '@/components/Avatar'
import { MatchCard } from '@/components/MatchCard'
import type { Match } from '@/types/match'
import { CHUNKY, MEN_BLUE, WOMEN_PURPLE } from '@/components/home/shared'
import { supabase } from '@/lib/supabase'
import { fetchPplDialog, type PplDialogData } from '@/lib/ppl-dialog-data'
import { divisionLabel, type PplLevel } from '@/lib/ppl-hub'
import styles from '@/components/world-cup/WorldCupTeam.module.css'

interface TeamSelection { teamId: string; seasonId: string; level: PplLevel; initialView?: 'roster' | 'matches' }

/** Each entry point keeps its own page state; the native dialog traps focus. */
export function PplTeamTrigger({ selection, children, className, style }: { selection: TeamSelection; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  const [opened, setOpened] = useState(false)
  const opener = useRef<HTMLDivElement>(null)
  const marker = useRef('')
  useEffect(() => {
    if (!opened) return
    const returnFocus = opener.current
    const onPop = () => setOpened(false)
    window.addEventListener('popstate', onPop)
    return () => { window.removeEventListener('popstate', onPop); returnFocus?.focus() }
  }, [opened])
  function open() {
    marker.current = `ppl-${Date.now()}-${Math.random()}`
    window.history.pushState({ ...window.history.state, pplDialog: marker.current }, '', window.location.href)
    setOpened(true)
  }
  function close() {
    if (window.history.state?.pplDialog === marker.current) window.history.back()
    else setOpened(false)
  }
  return <><div ref={opener} role="button" tabIndex={0} className={className} style={style} onClick={open} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open() } }}>{children}</div>{opened && <PplTeamDialog key={`${selection.teamId}-${selection.seasonId}-${selection.level}`} selection={selection} onClose={close} />}</>
}

function PplTeamDialog({ selection, onClose }: { selection: TeamSelection; onClose: () => void }) {
  const locale = useLocale()
  const t = useTranslations('ppl')
  const title = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState(selection.initialView ?? 'roster')
  const [state, setState] = useState<{ data: PplDialogData | null; error: boolean }>({ data: null, error: false })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const el = dialog.current
    const oldOverflow = document.body.style.overflow
    el?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { el?.close(); document.body.style.overflow = oldOverflow }
  }, [])
  useEffect(() => {
    let active = true
    fetchPplDialog(supabase, selection.teamId, selection.level, selection.seasonId)
      .then(data => { if (active) setState({ data, error: false }) })
      .catch(() => { if (active) setState({ data: null, error: true }) })
    return () => { active = false }
  }, [selection.teamId, selection.level, selection.seasonId, attempt])
  const isReady = state.data != null
  // Refresh the list while open so a scheduled court can become live; the
  // existing MatchCard subscription then handles individual live updates.
  useEffect(() => {
    if (view !== 'matches' || !isReady) return
    let active = true
    let inFlight = false
    const timer = window.setInterval(() => {
      if (inFlight || document.visibilityState !== 'visible') return
      inFlight = true
      fetchPplDialog(supabase, selection.teamId, selection.level, selection.seasonId)
        .then(data => { if (active) setState({ data, error: false }) })
        .catch(() => {})
        .finally(() => { inFlight = false })
    }, 30000)
    return () => { active = false; window.clearInterval(timer) }
  }, [view, isReady, selection.teamId, selection.level, selection.seasonId])
  const data = state.data
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  return createPortal(<dialog ref={dialog} className={styles.dialog} aria-labelledby={title} onCancel={e => { e.preventDefault(); onClose() }} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className={styles.content}>
      <header className={styles.header}>
        <Avatar className={`${crestStyles.crest} ${needsLightPplCrest(data?.team.name) ? crestStyles.light : ''}`} src={data?.team.crest_url} alt={data?.team.name ?? ''} size={48} unoptimized style={{ flex: '0 0 48px' }} />
        <div style={{ minWidth: 0 }}><small>{divisionLabel(selection.level)}{data?.rosterSeason?.season_year ? ` · ${data.rosterSeason.season_year}` : ''}</small><h2 id={title} style={{ overflowWrap: 'anywhere' }}>{data?.team.name ?? t('dialogTeam')}</h2></div>
        <button type="button" onClick={onClose} aria-label={t('dialogClose')}>×</button>
      </header>
      <nav className={styles.tabs} aria-label={t('dialogTeam')}>
        {(['roster','matches'] as const).map(tab => <button type="button" key={tab} aria-pressed={view === tab} onClick={() => setView(tab)} style={{clipPath:CHUNKY.button, ...(view === tab ? {background:'#7ed321',color:'#141414'} : {})}}>{tab === 'roster' ? t('dialogRoster') : t('dialogMatches')}</button>)}
      </nav>
      {!data && !state.error && <p role="status" className={styles.note}>{t('dialogLoading')}</p>}
      {state.error && <div role="alert" className={styles.note}>{t('dialogError')} <button type="button" onClick={() => { setState({ data: null, error: false }); setAttempt(n => n + 1) }}>{t('dialogRetry')}</button></div>}
      {data && view === 'roster' && (data.roster.length ? <ul className={styles.roster}>{data.roster.map(player => <li key={player.id}><Link href={`/player/${player.id}`}><Avatar src={player.avatar_url} alt={player.display_name || player.name} size={44} /><span>{player.display_name || player.name}</span><b aria-hidden="true">›</b></Link></li>)}</ul> : <p className={styles.note}>{t('dialogNoRoster')}</p>)}
      {data && view === 'matches' && (data.ties.length ? data.ties.map(({ tie, season, event, opponent, matches }) => <section key={tie.id} className={styles.matches}>
        <h3>{season.season_year ?? ''} · {event.name} · {tie.stage ?? ''}</h3>
        <p className={styles.note}>{t('dialogOpponent')}: {opponent?.name ?? '—'}{tie.scheduled_at ? ` · ${new Date(tie.scheduled_at).toLocaleDateString(locale)}` : ''}</p>
        {matches.length ? matches.map(match => <MatchCard key={match.id} match={match} genderColor={(match as Match & {category?: string}).category === 'women' ? WOMEN_PURPLE : MEN_BLUE} locale={locale} userTz={tz} tournamentLevel={selection.level} />) : <p className={styles.note}>{t('dialogPairsPending')}</p>}
      </section>) : <p className={styles.note}>{t('dialogNoMatches')}</p>)}
    </div>
  </dialog>, document.body)
}
