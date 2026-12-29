import type {TimelinePoint} from './tracking'

export type MethodologyId = 'net-actions' | 'v0.1' | 'v0.2' | 'v0.3' | 'v1.3' | 'v1.4' | 'v1.5' | 'v2.0'
export const DEFAULT_METHODOLOGY: MethodologyId = 'v1.5'
export const methodologies = [
 {id:'net-actions',label:'Original · Net actions',weighted:false,creationCredit:0,pairBonus:0,assistCredit:0,description:'Winners − unforced errors − forced errors − double faults. Equal weights; no Player Score.'},
 {id:'v0.1',label:'v0.1 · Pressure-weighted impact',weighted:true,creationCredit:0,pairBonus:0,assistCredit:0,description:'Winner +1, unforced error −1, forced error suffered −0.5. No credit for forced errors created.'},
 {id:'v0.2',label:'v0.2 · Forced-error creation',weighted:true,creationCredit:0.5,pairBonus:0,assistCredit:0,description:'v0.1 plus +0.5 to the identified opponent who created a forced error.'},
 {id:'v0.3',label:'v0.3 · Shared point bonus',weighted:true,creationCredit:0.5,pairBonus:0.05,assistCredit:0,description:'v0.2 plus a flat +0.05 to both players whenever their pair wins an observed point.'},
 {id:'v1.3',label:'v1.3 · Assisted winners · 50/50',weighted:true,creationCredit:0.5,pairBonus:0.05,assistCredit:0.5,description:'v0.3 with assisted winner credit split equally: +0.5 to the finisher and +0.5 to the recorded teammate, both pressure-weighted. Unassisted winners keep +1.'},
 {id:'v1.4',label:'v1.4 · Player Score · Greater separation',weighted:true,creationCredit:0.5,pairBonus:0.05,assistCredit:0.5,description:'Same impact and 50/50 assist split as v1.3. Player Score starts at 5 and adds 35 × impact / weighted observed points, bounded to 1–10.'},
 {id:'v1.5',label:'v1.5 · Individual performance · Stronger curve',weighted:true,creationCredit:0.5,pairBonus:0,assistCredit:0.5,description:'Individual impact with 50/50 assisted winners and no shared team bonus. Player Score uses a smooth curve: k=11 for positive impact and k=7 below zero, normalized by weighted observed points. Automatic scores stop at 9.9 until perfect-match completeness can be verified.'},
 {id:'v2.0',label:'v2.0 · Extended assist simulation',weighted:true,creationCredit:0.5,pairBonus:0,assistCredit:0.5,description:'The previous teammate and finisher split credit equally on verified winners and forced errors drawn. Incomplete sequences keep v1.5 credit. Pressure, penalties and the rating curve stay the same.'},
] as const

// Production is a point count. Splitting assisted winners affects only weighted impact.
export function productionPlayer(p: TimelinePoint) {
 if (p.player == null) return null
 if (p.outcome === 'winner') return p.player
 const by = p.forcedBy
 return p.outcome === 'forced' && by != null && Number.isInteger(by) && by >= 0 && by < 4 &&
   Math.floor(by / 2) !== Math.floor(p.player / 2) ? by : null
}

// Manual 2.0 uses pre-point context. A Star Point can affect impact weight independently.
export function isClutchPoint(p: TimelinePoint) {
 return !!(p.breakPoint || p.before?.phase === 'tiebreak' || p.setPoint?.a || p.setPoint?.b ||
   p.matchPoint?.a || p.matchPoint?.b)
}

export function pointWeight(p:TimelinePoint){
 return Math.max(1,
  p.breakPoint||p.star||p.before.phase==='tiebreak'?1.5:1,
  p.setPoint.a||p.setPoint.b?2:1,
  p.matchPoint.a||p.matchPoint.b?2.5:1)
}

export function playerScoreScale(id:MethodologyId=DEFAULT_METHODOLOGY){
 if(id==='v1.5'||id==='v2.0')return {neutral:5,sensitivity:null,perWeightedMatchPoints:100,min:1,max:9.9,decimals:1,curve:'tanh',positiveK:11,negativeK:7,amplitude:5,normalization:'individual impact / weighted observed points',perfectScore:'Reserved: zero UE, zero double faults, finished, full coverage and verified completeness. Verification is not recorded yet; automatic scores cap at 9.9.'}
 return {neutral:id==='v1.4'?5:6,sensitivity:id==='v1.4'?0.35:0.25,perWeightedMatchPoints:100,min:1,max:10,decimals:1}
}

export function playerScore(impact:number,weightedPoints:number,id:MethodologyId=DEFAULT_METHODOLOGY){
 if(weightedPoints<=0)return null
 if(id==='v1.5'||id==='v2.0'){
  const ratio=impact/weightedPoints,k=impact<0?7:11
  return Math.min(9.9,Math.round(Math.max(1,5+5*Math.tanh(k*ratio))*10)/10)
 }
 const scale=playerScoreScale(id)
 return Math.round(Math.max(scale.min,Math.min(scale.max,scale.neutral+scale.sensitivity!*scale.perWeightedMatchPoints*impact/weightedPoints))*10)/10
}

// Undefined means incomplete tracking. Null means a verified finish without an assist.
export type ScoringPoint = TimelinePoint & {sequenceAssistBy?: number | null}
export function scoringAssist(p:ScoringPoint,id:MethodologyId) {
 const producer=productionPlayer(p)
 if(producer===null||Math.floor(producer/2)!==(p.winner==='a'?0:1))return undefined
 const candidate=id==='v2.0' && p.sequenceAssistBy!==undefined
   ? p.sequenceAssistBy : p.outcome==='winner' ? p.assistBy : undefined
 return candidate===(producer^1)?candidate:undefined
}

export function formatImpact(value:number) {
 return value.toFixed(3).replace(/0$/, '')
}

// Input is the replayed active timeline: imports and undone events never add points.
export function methodologyAnalysis(points:ScoringPoint[],id:MethodologyId=DEFAULT_METHODOLOGY){
 const method=methodologies.find(m=>m.id===id)!
 const sequence=id==='v2.0'
 const precision=sequence?3:2
 const values=[0,0,0,0],generatedPoints=[0,0,0,0],bonuses=[0,0,0,0]
 let weightedPoints=0,forcedErrors=0,attributedForcedErrors=0,unclassifiedPoints=0
 const series=points.map(p=>{
  const weight=method.weighted?pointWeight(p):1
  weightedPoints+=weight
  const producer = productionPlayer(p)
  if(producer!==null){
   generatedPoints[producer]++
   const assistant=method.assistCredit>0?scoringAssist(p,id):undefined
   const credit=p.outcome==='winner'?1:method.creationCredit
   const share=assistant===undefined?0:method.assistCredit
   values[producer]+=weight*credit*(1-share)
   if(assistant!==undefined)values[assistant]+=weight*credit*share
  }
  if(p.player===null)unclassifiedPoints++
  else if(p.outcome==='unforced'||p.outcome==='double_fault')values[p.player]-=weight
  else if(p.outcome==='forced'){
   values[p.player]-=weight*(method.weighted?0.5:1)
   forcedErrors++
   if(producer!==null)attributedForcedErrors++
  }
  const start=p.winner==='a'?0:2
  for(let i=start;i<start+2;i++){values[i]+=method.pairBonus;bonuses[i]+=method.pairBonus}
  return {number:p.number,values:values.map(v=>Number(v.toFixed(precision)))}
 })
 return {
  methodology:method,observedPoints:points.length,weightedPoints,
  rules:{winner:1,assistedWinner:1-method.assistCredit,assist:method.assistCredit,...(sequence?{assistedForcedErrorCreated:0.25,forcingAssist:0.25}:{}),assistAttribution:sequence?'M10 sequence on complete rallies. Split winners and forcing shots equally. Incomplete rallies retain v1.5 attribution.':'Explicit teammate on a winner only; missing or invalid attribution keeps full winner credit',unforcedError:-1,forcedErrorSuffered:method.weighted?-0.5:-1,doubleFault:-1,forcedErrorCreated:method.creationCredit,pairPointBonus:method.pairBonus,pressure:method.weighted?{regular:1,breakStarTiebreak:1.5,set:2,match:2.5}:null,overlap:'Highest multiplier only; shared bonus is flat',score:method.weighted?playerScoreScale(id):null},
  coverage:{forcedErrors,attributedForcedErrors,unclassifiedPoints},series,
  players:values.map((impact,i)=>({impact:Number(impact.toFixed(precision)),normalizedImpact:weightedPoints?100*impact/weightedPoints:null,score:method.weighted?playerScore(impact,weightedPoints,id):null,generatedPoints:generatedPoints[i],pairBonus:Number(bonuses[i].toFixed(2))})),
 }
}
