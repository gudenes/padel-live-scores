'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Press } from '@/app/[locale]/(app)/play/_components/shared'
import styles from './WeeklyCelebration.module.css'

export interface WeeklyCelebrationResult {
  /** Stable award ID, not the current leaderboard position. */
  id: string
  status: 'confirmed' | 'pending'
  winnerName: string
  weekLabel: string
  prize: string
  /** Explain the actual award rule: rankings, eligibility or a draw. */
  winningReason: string
  firstChampion?: boolean
}

export interface WeeklyCelebrationCopy {
  history: string
  weekly: string
  champion: string
  youWon: string
  firstChampion: string
  prize: string
  replay: string
  skip: string
}

export const ENGLISH_CELEBRATION_COPY: WeeklyCelebrationCopy = {
  history: 'A little Padel Nachos history',
  weekly: 'This week belongs to',
  champion: 'Our first-ever champion',
  youWon: 'You won this week!',
  firstChampion: 'Founding champion',
  prize: 'Taking home',
  replay: 'Replay celebration',
  skip: 'Skip animation',
}

/** Presentational: only an explicitly confirmed award may be celebrated.
 * Pass MemberAvatar full for a saved member, or a full wardrobe Figure in a preview.
 * Playback is remembered per award + viewer on this device. No account writes.
 */
export default function WeeklyCelebration({ result, avatar, viewerKey, isWinner = false, copy = ENGLISH_CELEBRATION_COPY, nextEvent, onClose, onViewResults, closeLabel = 'View results', dismissLabel = 'Close celebration' }: {
  result: WeeklyCelebrationResult
  avatar: ReactNode
  viewerKey: string
  isWinner?: boolean
  copy?: WeeklyCelebrationCopy
  nextEvent?: string
  onClose?: () => void
  onViewResults?: () => void
  closeLabel?: string
  dismissLabel?: string
}) {
  const [sequence, setSequence] = useState(0)
  const [playing, setPlaying] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const storageKey = `pn:weekly-celebration:v1:${result.id}:${viewerKey}`

  useEffect(() => {
    if (result.status !== 'confirmed') return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const element = stage.current
    let active = true
    let started = false
    const begin = () => {
      if (!active || started) return
      started = true
      let seen = false
      try { seen = localStorage.getItem(storageKey) === 'seen' } catch { /* Storage can be disabled. */ }
      if (!seen && !motion.matches) {
        setSequence(n => n + 1)
        setPlaying(true)
      }
      try { localStorage.setItem(storageKey, 'seen') } catch { /* Replay still works. */ }
    }
    // Let SVG image layers load before the character entrance. A failed asset
    // must not prevent the award text from appearing or keep the page waiting.
    let loading = false
    const loadAvatar = () => {
      const images = Array.from(element?.querySelectorAll('image,img') ?? [])
      if (loading || !images.length) return
      loading = true
      const preloads = images.map(image => new Promise<void>(resolve => {
        const source = image.getAttribute('href') || image.getAttribute('src')
        if (!source) return resolve()
        const img = new Image()
        img.onload = () => resolve()
        img.onerror = () => resolve()
        img.src = source
      }))
      void Promise.all(preloads).then(begin)
    }
    // MemberAvatar resolves the saved wardrobe asynchronously; wait for its layers.
    const observer = new MutationObserver(loadAvatar)
    if (element) observer.observe(element, { childList: true, subtree: true })
    loadAvatar()
    const timeout = setTimeout(begin, 5000)
    const stopMotion = () => { if (motion.matches) setPlaying(false) }
    motion.addEventListener('change', stopMotion)
    return () => { active = false; observer.disconnect(); clearTimeout(timeout); motion.removeEventListener('change', stopMotion) }
  }, [storageKey, result.status])

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => setPlaying(false), 3200)
    return () => clearTimeout(timer)
  }, [playing, sequence])

  if (result.status !== 'confirmed') return null

  return <section className={styles.card} aria-label={`${result.weekLabel}: ${result.winnerName}`}>
    <header className={styles.header}>
      {/* Same brand header and button treatment as the invite experience. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/padelnachos-logo-v2.png" width="84" height="44" alt="Padel Nachos" />
      {onClose && <Press intent="intent-ghost" size="size-sm" className={styles.close} ariaLabel={dismissLabel} onClick={onClose}><span aria-hidden="true">×</span></Press>}
    </header>
    <div key={sequence} className={styles.scene} data-playing={playing}>
      <div className={styles.confetti} aria-hidden="true">{Array.from({ length: 32 }, (_, i) => <i key={i} style={{
        '--x': `${Math.cos(i * 2.4) * (120 + i * 4)}px`,
        '--y': `${80 + (i % 7) * 40}px`,
        '--spin': `${i % 2 ? -240 - i * 15 : 240 + i * 15}deg`,
        '--delay': `${550 + i % 5 * 40}ms`,
      } as CSSProperties} />)}</div>
      <div className={styles.reveal}>
        <p className={styles.champion}>{isWinner ? copy.youWon : result.firstChampion ? copy.champion : copy.weekly}</p>
        <h2>{result.winnerName}</h2>
        <p className={styles.week}>{result.weekLabel}</p>
      </div>
      <div className={styles.stage} ref={stage} role="img" aria-label={`${result.winnerName}'s character`}>
        <div className={styles.character}>{avatar}</div>
      </div>
      <div className={styles.story}>
        <div className={styles.prize}>
          <span className={styles.prizeLabel}>{copy.prize}</span>
          <strong>{result.prize}</strong>
        </div>
        <p className={styles.reason}>{result.winningReason}</p>
      </div>
    </div>
    {nextEvent && <p className={styles.nextEvent}>{nextEvent}</p>}
    <footer className={styles.footer}>
      {onClose && <Press block intent="intent-primary" size="size-md" onClick={onViewResults ?? onClose}>{closeLabel}</Press>}
    </footer>
  </section>
}
