import 'server-only'
import type { StaffUser } from '@/lib/scouting-permissions'

export function reviewModel(user: StaffUser | undefined) {
  if (!user?.isOperator || !process.env.OPENAI_API_KEY) return undefined
  return process.env.OPENAI_MODEL?.trim() || undefined
}
