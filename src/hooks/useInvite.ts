// src/hooks/useInvite.ts
//
// Invite state + share trigger for the current user. Lazily ensures
// the user has a referral code on first use, computes the shareable
// URL, loads the current invite count + ambassador tier, and exposes
// shareNow() that calls the Web Share API (or falls back to clipboard).

'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { accountSummary, accountAction } from '@/lib/account-summary'
import { tierForCount, AmbassadorTierSpec } from '@/lib/ambassador'
import { logActivity } from '@/lib/activity-log'
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'

const SHARE_TITLE = 'PadelNachos'
const SHARE_TEXT = 'Follow live padel scores on PadelNachos 🎾'

export interface UseInviteResult {
  inviteUrl: string | null
  inviteCount: number
  tier: AmbassadorTierSpec | null
  loading: boolean
  shareNow: () => Promise<{ ok: boolean; fallback: 'clipboard' | 'native' | null }>
}

export function useInvite(): UseInviteResult {
  const { user, loading: authLoading } = useAuth()
  const [invite, setInvite] = useState<{ id: string; code: string | null; count: number } | null>(null)

  useEffect(() => {
    let alive = true
    if (authLoading || !user) return
    const id = user.id
    void accountSummary(id)
      .then(data => data.referralCode ? data : accountAction(id, 'ensure-referral'))
      .then(data => {
        if (alive) setInvite({ id, code: data.referralCode, count: data.counts.referralCount })
      })
      .catch(() => {
        if (alive) setInvite({ id, code: null, count: 0 })
      })
    return () => { alive = false }
  }, [user, authLoading])

  const current = invite?.id === user?.id ? invite : null
  const loading = authLoading || (!!user && !current)
  const inviteCount = current?.count ?? 0
  const code = current?.code
  const inviteUrl = typeof window !== 'undefined'
    ? code
      ? `${window.location.origin}/home?ref=${code}`
      : window.location.origin
    : null

  const tier = tierForCount(inviteCount)

  const shareNow = useCallback(async (): Promise<{ ok: boolean; fallback: 'clipboard' | 'native' | null }> => {
    if (!inviteUrl) return { ok: false, fallback: null }

    // Prefer native share sheet. Inside Capacitor's WebView,
    // `navigator.share` is undefined but the Share plugin still opens
    // the native sheet — so we must gate on "native OR Web Share",
    // not on `navigator.share` alone.
    const canShare =
      Capacitor.isNativePlatform() ||
      (typeof navigator !== 'undefined' && typeof navigator.share === 'function')
    if (canShare) {
      try {
        await Share.share({ title: SHARE_TITLE, text: SHARE_TEXT, url: inviteUrl })
        if (user) { void logActivity(user.id, 'share') }
        return { ok: true, fallback: 'native' }
      } catch (err) {
        // User cancelled or share failed — fall through to clipboard
        if ((err as Error)?.name === 'AbortError') return { ok: false, fallback: null }
      }
    }

    // Clipboard fallback
    try {
      await navigator.clipboard.writeText(inviteUrl)
      if (user) { void logActivity(user.id, 'share') }
      return { ok: true, fallback: 'clipboard' }
    } catch {
      return { ok: false, fallback: null }
    }
  }, [inviteUrl, user])

  return { inviteUrl, inviteCount, tier, loading, shareNow }
}
