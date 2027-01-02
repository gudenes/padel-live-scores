import {auth} from '@/lib/auth'
import {canViewReports,canScout} from '@/lib/scouting-permissions'
import {redirect} from 'next/navigation'
import {hostedPreview} from '@/lib/scouting/projects/store'
import Projects from './Projects'
export const dynamic='force-dynamic'
export const metadata={title:'Projects · Padel Labs'}
export default async function Page(){
 const user=(await auth())?.user
 if(!user?.id||!canViewReports(user))redirect('/login')
 return <Projects readOnly={hostedPreview()} userId={user.id} canScout={canScout(user)} canShare={!!user.isOperator}/>
}
