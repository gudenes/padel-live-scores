// Auth.js must see the validated public origin, not Railway's internal URL.
import type {NextRequest} from 'next/server'
import {handlers} from '@/lib/auth'
import {publicAdminAuthRequest} from '@/lib/admin-auth-request'

export function GET(request: NextRequest) {
  return handlers.GET(publicAdminAuthRequest(request))
}
export function POST(request: NextRequest) {
  return handlers.POST(publicAdminAuthRequest(request))
}
