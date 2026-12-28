import type {Shot, ShotSide, ReturnType} from './shots'
import type {TimelinePoint} from './tracking'

type Confidence='high'|'medium'|'low'
type Contact={
  touchIndex?:number
  player:number
  shot?:Shot
  side?:ShotSide
  confidence?:Confidence
  returnType?:ReturnType
  smashType?:'power'|'soft'|'x3'
  t?:number
  order?:number[]
}
type Sample=[number|null,number|null,number|null]|null
export interface Observations {
  version:1
  confidence?:Confidence
  finalConfidence?:Confidence
  previousConfidence?:Confidence
  previousSide?:ShotSide
  previousReturnType?:ReturnType
  serve?:Contact
  taps?:(Contact & {index:number})[]
  changes?:{t:number,from:number[],to:number[],kind:'ends'|'switch'|'crossing'}[]
  movement?:[number,Sample,Sample,Sample,Sample][]
  lets?:number[]
}
export interface ContactRally {
  id:string
  touches?:{player:number,order:number[],snapshot?:{time:number}}[]
  attempts?:{touchIndex?:number,smashType?:Contact['smashType']}[]
  observations?:Observations
}

export function contactLog(points:TimelinePoint[],rallies:ContactRally[]){
  const byId=new Map(rallies.map(r=>[r.id,r]))
  const players=Array.from({length:4},()=>({forehand:0,backhand:0,unknown:0,classified:0,contacts:0,positions:0,speeds:0,totalKmh:0}))
  const log=points.flatMap(p=>{
    // On a net-post loss the timeline player committed the violation, without hitting the ball.
    const ending=p.outcome==='net_post'?p.lastContact:p
    if(ending?.player==null||!['winner','unforced','forced','net_post'].includes(p.outcome))return []
    const r=byId.get(p.id),o=r?.observations
    const annotations=new Map(o?.taps?.map(t=>[t.index,t]))
    const attempts=new Map(r?.attempts?.filter(a=>a.touchIndex!==undefined).map(a=>[a.touchIndex,a]))
    const contacts:Contact[]=(r?.touches??[]).map((t,index)=>{
      const a=annotations.get(index),smash=attempts.get(index)
      return {touchIndex:index,player:t.player,order:t.order,t:t.snapshot?.time,shot:smash?'smash':a?.shot,smashType:smash?.smashType,side:a?.side,returnType:a?.returnType,confidence:a?.confidence}
    })
    // Only merge adjacent matching identities. A missing tap must never shift
    // the final classification onto someone else's stroke.
    const last=contacts.at(-1)
    const finish:Contact={player:ending.player,shot:ending.shot,side:ending.side,returnType:p.returnType,confidence:o?.finalConfidence}
    if(last?.player===ending.player)Object.assign(last,finish)
    else contacts.push(finish)
    if(ending.previousPlayer!==undefined){
      const prior:Contact={player:ending.previousPlayer,shot:ending.previousShot,side:o?.previousSide,returnType:o?.previousReturnType,confidence:o?.previousConfidence}
      const before=contacts.at(-2)
      if(before?.player===prior.player){
        before.shot=prior.shot??before.shot
        before.returnType=prior.returnType??before.returnType
        before.side=prior.side??before.side
        before.confidence=prior.confidence??before.confidence
      }else contacts.splice(contacts.length-1,0,prior)
    }
    if(o?.serve){
      const first=contacts[0]
      if(first.shot==='serve'&&first.player===o.serve.player){
        first.side??=o.serve.side;first.t??=o.serve.t;first.confidence??=o.serve.confidence;first.order??=o.serve.order
      }else contacts.unshift({...o.serve,shot:'serve'})
    }
    const reply=contacts.find(c=>c.shot==='return')
    if(reply&&p.opening){
      reply.side??=p.opening.returnSide
      reply.returnType??=p.opening.returnType
    }
    for(const c of contacts){
      const stats=players[c.player]
      stats.contacts++
      stats[c.side??'unknown']++
      if(c.shot)stats.classified++
    }
    for(const [, ...samples] of o?.movement??[])samples.forEach((v,i)=>{
      if(v?.[0]!=null)players[i].positions++
      if(v?.[2]!=null){players[i].speeds++;players[i].totalKmh+=v[2]}
    })
    return [{id:p.id,contacts,confidence:o?.confidence,changes:o?.changes,lets:o?.lets}]
  })
  return {log,players:players.map(({totalKmh,...s})=>({...s,meanKmh:s.speeds?totalKmh/s.speeds:null}))}
}
