// apps/ops/src/app/page.tsx
// Route signed-in accounts by their current staff access.
// Anonymous users go to /login.

import { staffLanding } from '@/lib/scouting-permissions'
import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function RootPage() {
  const session = await auth()
  if (session?.user) {
    redirect(staffLanding(session.user))
  }
  redirect('/login')
}
