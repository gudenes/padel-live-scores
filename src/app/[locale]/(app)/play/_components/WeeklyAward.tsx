'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useSwipeDownToClose } from '@/hooks/useSwipeDownToClose'
import WeeklyCelebration from '@/components/play/WeeklyCelebration'
import { MemberAvatar } from '@/components/player/MemberAvatar'
import { PlayerFigure } from '@/components/PlayerAvatar'
import { localizedAwardText, parseWeeklyAwardResponse, type WeeklyAwardView } from '@/lib/play-weekly-award'
import { useApiResource } from './usePlayData'
import styles from './WeeklyAward.module.css'

const dismissedInMemory = new Set<string>()
const dismissalKey = (awardId: string, viewerKey: string) => `pn:weekly-popup:v2:${awardId}:${viewerKey}`
function wasDismissed(key: string) {
  if (dismissedInMemory.has(key)) return true
  try { return localStorage.getItem(key) === 'dismissed' } catch { return false }
}

/** Resolve the entry announcement before allowing automatic settlement catch-up. */
export function useWeeklyCelebration(userId: string | undefined, enabled: boolean) {
  const resource = useApiResource(userId ? `/api/play/weekly-award?week=0&viewer=${encodeURIComponent(userId)}` : null, parseWeeklyAwardResponse, enabled && !!userId)
  const [shownTo, setShownTo] = useState<string | null>(null)
  const data = resource.data
  const award = enabled && data && data.viewerKey === userId ? data.award : null
  const pending = !!(award && userId && !wasDismissed(dismissalKey(award.id, userId)))
  const checking = enabled && !!userId && resource.status === 'loading'
  const onShown = useCallback(() => { if (userId) setShownTo(userId) }, [userId])
  return { award, pending, onShown, suppressSettlements: checking || pending || (!!userId && shownTo === userId) }
}

export function AwardPopup({ award, viewerKey, onShown, onViewResults }: {
  award: WeeklyAwardView; viewerKey: string; onShown?: () => void; onViewResults?: () => void
}) {
  const locale = useLocale(), t = useTranslations('play.celebration')
  const dismissedKey = dismissalKey(award.id, viewerKey)
  const [open, setOpen] = useState(() => !wasDismissed(dismissedKey))
  const dialog = useRef<HTMLDialogElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element || !open) return
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    onShown?.()
    return () => {
      element.close()
      document.body.style.overflow = overflow
      previous?.focus({ preventScroll: true })
    }
  }, [open, onShown])
  const dismiss = () => {
    dismissedInMemory.add(dismissedKey)
    try { localStorage.setItem(dismissedKey, 'dismissed') } catch { /* Optional persistence. */ }
    setOpen(false)
  }
  const swipe = useSwipeDownToClose({ onClose: dismiss, scrollRef: sheet, disabled: !open })
  const date = (value: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`))
  return <>
    <dialog ref={dialog} className={styles.dialog} aria-label={`${award.isWinner ? t('youWon') : award.firstChampion ? t('champion') : t('weekly')}: ${award.winnerName}`} onClick={event => { if (event.target === event.currentTarget) dismiss() }} onCancel={event => { event.preventDefault(); dismiss() }} onClose={() => { if (!dialog.current?.open) setOpen(false) }}>
      {open && <div ref={sheet} className={styles.sheet} {...swipe.bind} style={swipe.style}>
      <div className={styles.handle} aria-hidden="true" />
      <WeeklyCelebration viewerKey={viewerKey} isWinner={award.isWinner} onClose={dismiss} onViewResults={() => { dismiss(); onViewResults?.() }} closeLabel={t('close')} dismissLabel={t('dismiss')}
        result={{ id: award.id, status: 'confirmed', winnerName: award.winnerName, firstChampion: award.firstChampion,
          weekLabel: `${date(award.weekStart)} – ${date(award.weekEnd)}`,
          prize: localizedAwardText(award.prize, locale), winningReason: localizedAwardText(award.winningReason, locale) }}
        nextEvent={award.nextEvent ? localizedAwardText(award.nextEvent, locale) : undefined}
        copy={{ history: t('history'), weekly: t('weekly'), champion: t('champion'), youWon: t('youWon'), firstChampion: t('firstChampion'), prize: t('prize'), replay: t('replay'), skip: t('skip') }}
        avatar={award.artwork
          // Generated artwork includes the character and the confirmed prize.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={award.artwork} alt={`${award.winnerName} · ${localizedAwardText(award.prize, locale)}`} />
          : <MemberAvatar userId={award.winnerUserId} full fallback={<PlayerFigure outfit="starter" />} />}
      /></div>}
    </dialog>
  </>
}
