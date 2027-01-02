import { describe, expect, it } from 'vitest'
import { qualitySummary, priorCoreQuality } from '@/lib/scouting/data-quality'
import { ultraCoverage } from '@/lib/scouting/ultra-coverage'
import { verifiedComparisons } from '../verified-comparisons'
import type { ReviewedChart } from '../reviewed-batch'

function fixture() {
  const point = {
    start: 5, end: 9, winner: 'a', outcome: 'winner', server: 0,
    contacts: ['serve','return','smash'].map((shot, t) => ({t: 5+t, player: t===1 ? 2 : 0, shot})),
  }
  const chart = { points:[point], source:{duration:10,sha256:'b'.repeat(64)}, fullCoverage:true,
    officeReview:{reviewed:'a'.repeat(64),obscured:[]}, windows:[{start:0,end:10,checked:true,gap:false}] } as unknown as ReviewedChart
  const difference = {point:1,field:'outcome',first:'winner',repeat:'forced',stroke:null}
  const entry = {...difference, result:'winner',from:5,to:8,clipSHA256:'e'.repeat(64),evidence:'No deflection on the reverse angle.'}
  const proof: Parameters<typeof verifiedComparisons>[1] = {
    resolutions:{version:1,source:chart.source.sha256,reviewed:chart.officeReview.reviewed,entries:[entry]},
    rallies:{events:{differences:[difference]}},openings:{cases:[]},
    expansion:{observations:[[1,0,'smashCount',1,0,true]]},
  }
  const sample = ['Winning pair','Ending type','Smash count'].map((label,i)=>({label,known:i===0?1:0,total:1}))
  return {chart,proof,sample,entry}
}
describe('Signed field-level adjudication',()=>{
  it('uses the verified numerator once, preserving blind rows and historical grading',()=>{
    const {chart,proof,sample,entry}=fixture()
    proof.resolutions!.entries.push({...entry,field:'smashCount',first:1,repeat:0,result:1})
    const verified=verifiedComparisons(chart,proof,sample,true)
    expect(verified.map(r=>r.known)).toEqual([1,1,1])
    expect(sample.map(r=>r.known)).toEqual([1,0,0])
    const coverage=ultraCoverage(chart,[])
    const input={points:1,rows:[{label:'Timed',known:1,total:1}]}
    const review={source:'ultra14' as const,coverage,sample,verified,tracking:true,video:true}
    expect(qualitySummary(input,review)).toMatchObject({score:100,agreement:100,blindAgreement:expect.closeTo(100/3)})
    expect(priorCoreQuality(input,review).score).toBe(77)
    expect(qualitySummary(input,{...review,verified:undefined}).score).toBe(77)
    expect(()=>qualitySummary(input,{...review,verified:verified.slice(1)})).toThrow()
    expect(()=>verifiedComparisons(chart,proof,sample,false)).toThrow()
  })
  it('requires an original comparable difference, an exact reviewed result and a source interval',()=>{
    for (const change of [{point:2},{first:'forced'},{repeat:null},{result:'forced'},{stroke:1},{evidence:''},
      {clipSHA256:'bad'},{to:6},{from:8},{to:12},{field:'returnTechnique'}]){
      const {chart,proof,sample,entry}=fixture()
      Object.assign(entry,change)
      expect(()=>verifiedComparisons(chart,proof,sample,false)).toThrow()
    }
  })
  it('rejects duplicate, open, foreign-source and stale cases',()=>{
    const {chart,proof,sample,entry}=fixture()
    const run=()=>verifiedComparisons(chart,proof,sample,false)
    proof.resolutions!.entries.push(entry)
    expect(run).toThrow()
    proof.resolutions!.entries.pop()
    chart.points[0].ending={unresolved:true}
    expect(run).toThrow()
    delete chart.points[0].ending
    chart.source.sha256='c'.repeat(64)
    expect(run).toThrow()
    chart.source.sha256=proof.resolutions!.source
    chart.officeReview.reviewed='d'.repeat(64)
    expect(run).toThrow()
  })
})
