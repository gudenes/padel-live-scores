import 'server-only'
import { cache } from 'react'
import { auth } from '@/lib/auth'

// React scopes this memoization to one server render. Proxy and API requests
// still perform their own authorization, including after grant revocation.
export const scoutingSession = cache(async () => auth())
