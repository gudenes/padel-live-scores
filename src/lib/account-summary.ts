import type { Counts } from './gamification'
import { withTimeout } from './with-timeout'

export type AccountSummary = {
  id: string
  display_name: string | null
  avatar_url: string | null
  preferred_country: string | null
  referralCode: string | null
  badgeCount: number
  geniusInterest: boolean
  counts: Counts
}

type Action = 'ensure-referral' | 'notify-genius'

// Only coalesce concurrent reads for the same session user. No persistent cache.
const pending = new Map<string, Promise<AccountSummary>>()
async function request(userId: string, action?: Action): Promise<AccountSummary> {
  const response = await fetch('/api/me/summary', {
    cache: 'no-store',
    method: action ? 'POST' : 'GET',
    headers: { 'X-Account-Id': userId, ...(action && { 'Content-Type': 'application/json' }) },
    body: action ? JSON.stringify({ action }) : undefined,
  })
  if (!response.ok) throw new Error('Account request failed (' + response.status + ')')
  const data: AccountSummary = await response.json()
  if (data.id !== userId) throw new Error('Account changed')
  return data
}

export function accountSummary(userId: string, refresh = false) {
  const active = pending.get(userId)
  if (active && !refresh) return active
  const flight = withTimeout(request(userId), 10_000, 'account summary').finally(() => {
    if (pending.get(userId) === flight) pending.delete(userId)
  })
  pending.set(userId, flight)
  return flight
}

export function accountAction(userId: string, action: Action) {
  pending.delete(userId)
  return withTimeout(request(userId, action), 10_000, action)
}
