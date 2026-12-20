'use client'

import { useEffect, useState } from 'react'
import { accountSummary } from '@/lib/account-summary'
import type { Counts } from '@/lib/gamification'

export function useProfileCounts(id?: string) {
  const [result, setResult] = useState<{id: string; counts: Counts | null} | null>(null)
  useEffect(() => {
    if (!id) return
    let alive = true
    void accountSummary(id)
      .then(data => { if (alive) setResult({ id, counts: data.counts }) })
      .catch(() => { if (alive) setResult({ id, counts: null }) })
    return () => { alive = false }
  }, [id])
  return {
    counts: result && result.id === id ? result.counts : null,
    countsLoading: !!id && result?.id !== id,
  }
}
