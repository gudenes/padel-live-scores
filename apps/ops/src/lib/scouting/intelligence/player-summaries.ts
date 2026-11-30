import type {HistoryMatch} from './data'
import {aggregate, type Person, type Match} from './model'
import {officialSeason, playerWon, historyGroups, partnership, averageOfficialDuration} from './history'

// Admin-only projection. A customer provider must scope source records BEFORE calling this.
export function playerSummaries(data:{people:Person[];matches:Match[];history:HistoryMatch[]},ids:string[],year:string){
 const matches=data.matches.filter(m=>m.date?.startsWith(year))
 return ids.map(id=>{
  const p=data.people.find(p=>p.id===id)
  if(!p)throw new Error('Player not found')
  const history=data.history.filter(m=>m.date?.startsWith(year)&&m.playerIds.includes(id)).sort((a,b)=>(b.date??'').localeCompare(a.date??''))
  const season=officialSeason(history,id),s=aggregate(matches,[id])
  const latest=history.find(m=>m.status==='finished'),partner=latest?.names[latest.playerIds.indexOf(id)^1]??null
  const project=(m:HistoryMatch)=>({id:m.id,manual:m.manual,date:m.date,tournament:m.tournament,tournamentId:m.tournamentId,tournamentCountry:m.tournamentCountry??null,level:m.level,round:m.round,names:m.names,score:m.score,status:m.status,winner:m.winner,playerIds:m.playerIds,countries:m.countries,duration:m.duration,court:m.court,won:m.status==='finished'&&[1,2].includes(m.winner??0)?playerWon(m,id):null,scouted:m.scouted})
  const selected=matches.filter(m=>m.players.some(p=>p.id===id))
  const endings=selected.flatMap(m=>m.points.filter(p=>p.player===id).map(p=>({id:p.id,number:p.number,outcome:p.outcome,shot:p.shot,matchId:m.id,tournament:m.tournament,date:m.date})))
  const partners=[...new Set(history.map(m=>m.playerIds[m.playerIds.indexOf(id)^1]).filter((v):v is string=>!!v))].map(partnerId=>{const h=history.find(m=>m.playerIds.includes(partnerId))!,stats=partnership(history,id,partnerId);return {id:partnerId,name:h.names[h.playerIds.indexOf(partnerId)],total:stats.total,wins:stats.wins,losses:stats.losses,scouted:stats.scouted,last:stats.last?.date,tournament:stats.last?.tournament}}).sort((a,b)=>b.total-a.total)
  return {canonicalId:id,name:p.name,partner,partnerId:latest?.playerIds[latest.playerIds.indexOf(id)^1]??null,partnerDate:latest?.date,countryCode:p.country,rank:p.ranking,avatar:p.avatar_url,category:p.category,side:p.side??null,
   biography:{birthRegion:p.birth_region??null,birthStatus:p.birth_status??null,height:p.height??null,birthplace:p.birthplace??null,birthdate:p.birthdate??null,hand:p.hand??null},
   wins:season.wins,losses:season.losses,titles:season.titles.length,tournaments:historyGroups(history).length,months:season.months,titleMatches:season.titles.map(project),partners,historyCount:history.length,profileMatches:history.slice(0,500).map(project),profileTruncated:history.length>500,recentForm:history.filter(m=>m.status==='finished'&&[1,2].includes(m.winner??0)).slice(0,10).reverse().map(project),
   details:{breakWon:s.breakWon,breakTotal:s.breakTotal,breakSaved:s.breakSaved,breakFaced:s.breakFaced,starWon:s.starWon,starTotal:s.starTotal,starMatches:s.starMatches,goldenWon:s.goldenWon,goldenTotal:s.goldenTotal,goldenMatches:s.goldenMatches,recovered:s.recovered,recoveryWinners:s.recoveryWinners,rallyShots:s.rallyShots,rallySamples:s.rallySamples,officialDuration:averageOfficialDuration(history),endings:endings.slice(0,500),endingCount:endings.length},
   form:history.filter(m=>m.status==='finished'&&[1,2].includes(m.winner??0)).slice(0,10).reverse().map(m=>playerWon(m,id)?'W':'L').join(''),
   scouting:{scouted:s.matches,points:s.points,impact:s.matches?s.impact/s.matches:null,winners:s.points?s.winners/s.points*100:null,unforced:s.points?s.unforced/s.points*100:null,smash:s.smashes?s.smashWinners/s.smashes*100:null},
   recentMatches:history.slice(0,20).map(m=>({id:m.id,manual:m.manual,date:m.date,tournament:m.tournament,round:m.round,names:m.names,score:m.score,status:m.status,won:m.status==='finished'&&[1,2].includes(m.winner??0)?playerWon(m,id):null,scouted:m.scouted}))}
 })
}
export function parseSummaryQuery(query:URLSearchParams){
 const ids=[...new Set((query.get('players')??'').split(',').filter(Boolean))],year=query.get('year')??''
 if(!ids.length||ids.length>12||ids.some(id=>! /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))||!/^20[0-9]{2}$/.test(year))throw new Error('Provide 1–12 player UUIDs and a four-digit season.')
 return {ids,year}
}
