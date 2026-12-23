import {Suspense} from 'react'
import {scoutingSession} from '@/lib/scouting/request-session'
import Intelligence from './Intelligence'
export const metadata={title:'Player intelligence · Padel Labs Admin'}
export default async function Page(){const user=(await scoutingSession())?.user;return <Suspense fallback={<p role="status">Loading player intelligence…</p>}><Intelligence userId={user?.id??''}/></Suspense>}
