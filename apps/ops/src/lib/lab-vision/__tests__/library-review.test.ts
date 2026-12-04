import {describe,it,expect} from 'vitest'
import {resolveAnnotationRevision} from '../library-review'
describe('Saved annotation review',()=>{
 it('resolves latest revisions including rejection without changing original times',()=>{const a={id:'a',time:10.133},b={id:'b',supersedes:'a',time:10.2},c={id:'c',supersedes:'b',status:'excluded'};expect(resolveAnnotationRevision([a,b,c],'a')).toEqual(c);expect(a.time).toBe(10.133)})
 it('selects manual annotations by ID rather than an absent candidate ID',()=>{const rows=[{id:'a',time:1},{id:'b',time:2}];expect(resolveAnnotationRevision(rows,'b')).toEqual(rows[1]);expect(resolveAnnotationRevision(rows,undefined)).toBeUndefined()})
})

import {libraryEligibility} from '../library-review'
describe('Library eligibility filter matches training requirements',()=>{
 const shot={kind:'Shot contact',shot:'Smash',status:'verified',timingVerified:true,player:'A',time:10,start:9,end:11,box:{x:.1,y:.1,width:.2,height:.4}}
 it('includes missing boxes, even when a stale stored eligibility flag says ready',()=>{expect(libraryEligibility({...shot,box:null,trainingEligible:true},60)).toMatchObject({eligible:false,needsReview:true,reasons:['Hitter box']})})
 it('does not send rejected shots into the not-eligible correction queue',()=>{expect(libraryEligibility({...shot,status:'excluded'},60).needsReview).toBe(false)})
 it('recognizes smash and recomputes eligibility after a correction',()=>{expect(libraryEligibility(shot,60).eligible).toBe(true);expect(libraryEligibility({...shot,end:70},60).reasons).toContain('Clip bounds')})
})

import {libraryServeFields} from '../library-review'
import {parseAnnotation} from '../annotations'
describe('Serve metadata through saved-annotation corrections',()=>{
 const players=['A','B','C','D'],box={x:.1,y:.1,width:.1,height:.3}
 const participants=players.map((player,i)=>({player,role:['Server','Server’s partner','Receiver','Receiver’s partner'][i],visibility:'visible',box}))
 const saved={kind:'Shot contact',time:10,start:9,end:11,player:'A',box,boxOrigin:'human',shot:'Serve',side:'Forehand',direction:'Unknown',status:'verified',notes:'Reviewed serve',confirmed:true,candidateId:'pose-wrist-peaks-v1:p0:10.000',serveAttempt:'First',viewpoint:'Back',participants,serveDecision:'serve'}
 function correction(decision:string,shot='Serve',source:Record<string,unknown>=saved){
  return {...source,...libraryServeFields(source,decision,shot),shot,confirmed:decision==='shot',status:decision==='shot'?'verified':decision==='not_contact'?'excluded':'needs_review',quickDecision:null}
 }
 it('keeps the approved serve and its role validation when only the hitter box changes',()=>{
  const before=JSON.stringify(saved),changedBox={...box,width:.15}
  const result=parseAnnotation({...correction('shot'),box:changedBox},60,players)
  expect(result).toMatchObject({serveDecision:'serve',serveAttempt:'First',viewpoint:'Back',box:changedBox,participants})
  expect(()=>parseAnnotation({...correction('shot'),player:'B'},60,players)).toThrow(/roles/)
  expect(()=>parseAnnotation({...correction('shot'),participants:participants.map((p,i)=>({...p,role:['Server','Receiver','Server’s partner','Receiver’s partner'][i]}))},60,players)).toThrow(/teams/)
  expect(JSON.stringify(saved)).toBe(before)
 })
 it('clears the approved serve and serve-only fields when the human changes its class',()=>{
  const result=parseAnnotation(correction('shot','Volley'),60,players)
  expect(result).toMatchObject({shot:'Volley',status:'verified',serveDecision:null,participants:null,serveAttempt:'Unknown',viewpoint:'Back'})
 })
 it('transitions an uncertain or rejected contact without keeping an approved serve',()=>{
  expect(parseAnnotation(correction('uncertain'),60,players)).toMatchObject({serveDecision:'uncertain',status:'needs_review',confirmed:false,timingVerified:false})
  expect(parseAnnotation(correction('not_contact'),60,players)).toMatchObject({serveDecision:'not_serve',status:'excluded',confirmed:false})
  expect(parseAnnotation(correction('uncertain','Volley'),60,players)).toMatchObject({serveDecision:null,participants:null,status:'needs_review'})
 })
 it('does not silently grant a serve-specific approval to a newly classified or previously uncertain serve',()=>{
  expect(parseAnnotation(correction('shot','Serve',{...saved,shot:'Groundstroke',serveDecision:null,participants:null}),60,players).serveDecision).toBeNull()
  expect(parseAnnotation(correction('shot','Serve',{...saved,serveDecision:'uncertain'}),60,players).serveDecision).toBeNull()
 })
})
