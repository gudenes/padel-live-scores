import { accessUnavailableMessage } from '@/lib/access-unavailable'
import {ScoutingNavigation} from '@/components/scouting/ScoutingNavigation'
import { scoutingSession } from '@/lib/scouting/request-session'
import { canViewReports } from '@/lib/scouting-permissions'
import { redirect } from 'next/navigation'
import {PlayerDrawerProvider} from '@/components/player-drawer-context'
import {PlayerDrawerHost} from '@/components/PlayerDrawerHost'
import { AppShell } from '@/components/shell/AppShell'
export default async function Layout({children}:{children:React.ReactNode}) {
 const session = await scoutingSession()
 const user = session?.user
 if (session?.accessUnavailable) return <p role="alert">{accessUnavailableMessage}</p>
 if(!user)redirect('/login')
 if(!canViewReports(user))redirect('/not-authorized')
 if(user.isOperator)return <PlayerDrawerProvider><AppShell userEmail={user.email}><ScoutingNavigation userId={user.id??''}>{children}</ScoutingNavigation></AppShell><PlayerDrawerHost/></PlayerDrawerProvider>
 return <AppShell userEmail={user.email} scoped><ScoutingNavigation userId={user.id??''}>{children}</ScoutingNavigation></AppShell>
}
