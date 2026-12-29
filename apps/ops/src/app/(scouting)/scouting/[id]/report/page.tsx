import {loadResearch,researchView,researchSummary} from '@/lib/lab-vision/ultra/research'
import ResearchReport from './ResearchReport'
import Link from 'next/link'
import {provisionalReport} from '@/lib/scouting/provisional-report'
import {reportTracking} from '@/lib/scouting/intelligence/guide-pilot'
import {reportSession} from '@/lib/scouting/report-session'
import MatchWorkspace from './MatchWorkspace'
import ComparisonPage from './Comparison'
import {approvedDigest,loadComparison} from '@/lib/lab-vision/ultra/comparison'
import {canScout,canViewReports} from '@/lib/scouting-permissions'
import {reportContext} from '@/lib/scouting/report-context'
import {compactPlayerName} from '@/lib/scouting/report-view'
import {scoutingSession} from '@/lib/scouting/request-session'
import {RecordRecentMatch} from '../../RecentMatches'
import SavedScoutingReport from './SavedScoutingReport'
export const metadata={title:'Scouting report & insights · Padel Labs Admin'}
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{liveReview?:string;tab?:string;methodology?:string}>}){
 const query=await searchParams
 const liveReview=process.env.SCOUT_LIVE_EXPERIMENT==='1'&&query.liveReview==='1'
 const {id}=await params
 if(query.tab==='research'&&!liveReview){
   const user=(await scoutingSession())?.user
   if(!user?.id||!canViewReports(user))return <p>Sign in to view this report.</p>
   const data=await loadResearch(id).then(r=>r?researchView(r,!!user.isOperator):null).catch(()=>undefined)
   return data?<ResearchReport key={data.s.digest+data.tag} data={data}/>:<p>{data===null?'No published Ultra report.':'Ultra report temporarily unavailable.'} <Link href="/scouting/ultra">All Ultra reports</Link></p>
 }
 if(query.tab==='ultra14' && approvedDigest(id) && !liveReview){
   const user=(await scoutingSession())?.user
   if(!user?.id || !canViewReports(user))return <p>Sign in to view this comparison.</p>
   const data=await loadComparison(id).catch(()=>undefined)
   return <ComparisonPage id={id} data={data} operator={!!user.isOperator}/>
 }
 const [context,session,initialReport]=await Promise.all([
   reportContext(id), scoutingSession(), liveReview ? undefined : reportSession(id,query.tab==='manual')
 ])
 const user=session?.user
 const study=!liveReview&&user?.id&&canViewReports(user)&&!initialReport ? await researchSummary(id).catch(()=>null) : null
 const provisional=study ? await provisionalReport(id, initialReport).catch(() => null) : null
 const names=(context.players??[]).map(p=>p.display_name||p.name);
 const label=names.length?names.slice(0,2).join(' / ')+' vs '+names.slice(2).join(' / '):'';
 return <>{label&&<RecordRecentMatch userId={user?.id??''} id={id} label={label} tournament={context.meta.tournament??''} players={(context.players??[]).map(p=>({name:compactPlayerName(p.display_name||p.name),avatar:p.avatar_url??null}))}/>}<MatchWorkspace key={id+':'+(query.tab??'')} initialLive={query.tab==='live'} matchId={id} enabled={canScout(user)} localTest={process.env.SCOUT_LIVE_EXPERIMENT==='1'}><>{liveReview&&<p role="status" style={{padding:"12px 24px",background:"#eaf5c6"}}>Local server review · Test data only; not published to production.</p>} {study&&!provisional&&<Link className="ui-btn" data-variant="secondary" href={'/scouting/'+id+'/report?tab=research'}>Ultra 1.4 · {study.held.length?'Review flagged points':'View research report'}</Link>}<SavedScoutingReport trackingFacts={initialReport?.edition ? undefined : await reportTracking(id, provisional?.initialReport ?? initialReport)} canViewCoverage={!!user?.isOperator} manualBackup={query.tab==='manual'&&!!approvedDigest(id)} comparisonAvailable={!liveReview&&!!approvedDigest(id)&&canViewReports(user)} initialMethodology={query.methodology==='v2.0'?'v2.0':undefined} initialReport={provisional?.initialReport ?? initialReport} provisional={provisional?.details} liveReview={liveReview} canShare={!initialReport?.edition&&!provisional&&!liveReview&&!!user?.isOperator} userId={user?.id??''} matchId={id} context={context}/></></MatchWorkspace></>
}
