import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { Office } from './Office'

export const metadata = { title: 'Scouting Office · Padel Labs', robots: { index: false } }

export default async function OfficePage() {
  const session = await auth()
  if (!session?.user) redirect('/login')
  if (session.accessUnavailable || session.user.isOperator !== true) redirect('/not-authorized')
  return <Office />
}
