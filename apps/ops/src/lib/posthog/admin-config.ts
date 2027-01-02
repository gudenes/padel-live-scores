import 'server-only'
import { createHmac } from 'node:crypto'
import type { StaffUser } from '@/lib/scouting-permissions'

export type AdminAnalyticsConfig = {
  token: string
  distinctId: string
  role: 'admin' | 'scouter' | 'viewer'
}

// Evaluated only after the layout has checked the signed-in user's permissions.
// Never serialize the raw account ID, the signing secret or a HogQL API credential.
export function adminAnalyticsConfig(
  user: StaffUser,
  env: NodeJS.ProcessEnv = process.env,
): AdminAnalyticsConfig | null {
  const token = (env.POSTHOG_ADMIN_PROJECT_TOKEN ?? env.NEXT_PUBLIC_POSTHOG_KEY)?.trim()
  const secret = env.AUTH_SECRET
  const role = user.isOperator ? 'admin' : user.isScouter ? 'scouter' : user.isViewer ? 'viewer' : null
  if (
    env.NODE_ENV !== 'production' ||
    (env.RAILWAY_ENVIRONMENT_NAME && env.RAILWAY_ENVIRONMENT_NAME !== 'production') ||
    env.POSTHOG_ADMIN_DISABLED === 'true' ||
    !role ||
    !user.id ||
    !secret ||
    !token?.startsWith('phc_')
  )
    return null
  const hash = createHmac('sha256', secret)
    .update('padel-ops:posthog:v1:' + user.id)
    .digest('hex')
  return { role, token, distinctId: 'ops_' + hash }
}
