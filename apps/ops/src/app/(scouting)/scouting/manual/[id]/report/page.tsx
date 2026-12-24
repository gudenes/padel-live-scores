import MatchWorkspace from '../../../[id]/report/MatchWorkspace'
import {canScout} from '@/lib/scouting-permissions'
import {scoutingSession} from '@/lib/scouting/request-session'
import {reportContext} from '@/lib/scouting/report-context'
import SavedScoutingReport from '../../../[id]/report/SavedScoutingReport'
export const metadata={title:'Private scouting report · Padel Labs Admin'}
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{tab?:string;liveReview?:string}>}){
 const {id}=await params
 const user=(await scoutingSession())?.user
 const localTest=process.env.SCOUT_LIVE_EXPERIMENT==='1',query=await searchParams
 return <MatchWorkspace manual initialLive={query.tab==='live'} matchId={id} enabled={canScout(user)} localTest={localTest}><SavedScoutingReport canViewCoverage={!!user?.isOperator} liveReview={localTest&&query.liveReview==='1'} canShare={!!user?.isOperator} userId={user?.id??''} matchId={id} manual context={await reportContext(id,true)}/></MatchWorkspace>
}
