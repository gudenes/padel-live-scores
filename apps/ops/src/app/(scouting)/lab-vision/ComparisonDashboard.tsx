'use client'
import {useMemo,useState} from 'react'
import {compareEvaluations,type ComparisonMetrics,type ComparisonSlice,type EvaluationSnapshot,type ComparableEvaluation} from '@/lib/lab-vision/evaluation-comparison'
import type {Sample} from '@/lib/lab-vision/training'
const pct=(n:number|null)=>n===null?'Not evaluated':`${(n*100).toFixed(1)}%`
const delta=(n:number|null)=>n===null?'—':`${n>=0?'+':''}${(n*100).toFixed(1)} pp`
function Slices({title,rows,comparing}:{title:string;rows:ComparisonSlice[];comparing:boolean}){
 return <section className="lv-card"><h4>{title}</h4><div className="lvt-scroll"><table className="lvt-table"><thead><tr><th>Group</th><th>Coverage</th><th>Accuracy</th>{comparing&&<th>Change on common clips</th>}</tr></thead><tbody>{rows.map(s=><tr key={s.value}><th scope="row">{s.value}</th><td>{s.candidate.coverage.evaluated} / {s.total}</td><td>{pct(s.candidate.metrics.accuracy)}</td>{comparing&&<td>{delta(s.common.accuracyDelta)}<small className="lvt-block">{s.common.count} common clips</small></td>}</tr>)}</tbody></table></div></section>
}
function ClassScores({metrics,baseline,comparing}:{metrics:ComparisonMetrics;baseline:ComparisonMetrics;comparing:boolean}){
 return <div className="lvt-scroll"><table className="lvt-table"><thead><tr><th>Class</th><th>Reference clips</th><th>Precision</th><th>Recall</th><th>F1</th>{comparing&&<th>F1 change</th>}</tr></thead><tbody>{metrics.classes.map(c=>{
  const b=baseline.classes.find(x=>x.name===c.name)
  return <tr key={c.name}><th scope="row">{c.name}</th><td>{c.support}</td><td>{pct(c.precision)}</td><td>{pct(c.recall)}</td><td>{c.support===0?'No reference examples':pct(c.f1)}</td>{comparing&&<td>{c.support&&b?.support&&c.f1!==null&&b.f1!==null?delta(c.f1-b.f1):'—'}</td>}</tr>
 })}</tbody></table></div>
}
export default function ComparisonDashboard({snapshot,evaluations}:{snapshot:Sample;evaluations:Sample[]}){
 const [baselineId,setBaselineId]=useState(''),[candidateId,setCandidateId]=useState(''),[gender,setGender]=useState(''),[level,setLevel]=useState('')
 const candidate=evaluations.find(e=>e.id===candidateId)??evaluations.at(-1),baseline=evaluations.find(e=>e.id===baselineId)??evaluations[0],comparing=!!candidate&&!!baseline&&candidate.id!==baseline.id
 const result=useMemo(()=>{if(!candidate||!baseline)return {comparison:null,error:''};try{return {comparison:compareEvaluations(snapshot as EvaluationSnapshot,baseline as ComparableEvaluation,candidate as ComparableEvaluation,{gender:gender||undefined,level:level||undefined}),error:''}}catch(e){return {comparison:null,error:(e as Error).message}}},[snapshot,candidate,baseline,gender,level])
 const d=result.comparison
 if(!candidate)return <section className="lv-card lvt-section"><h3>Candidate comparison</h3><p>Import an evaluation to see class scores, confusion and dataset coverage here. A second evaluation of the same snapshot enables comparison.</p></section>
 const choices=(key:'gender'|'level')=>[...new Set<string>((snapshot.samples??[]).map((s:Sample)=>s.datasetMetadata?.[key]??'unknown'))].sort()
 return <section className="lvt-section lvt-comparison"><div className="lvt-title"><div><h3>Did the next model improve?</h3><p>Scores recalculated from this frozen dataset. Comparisons use the same test clips evaluated by both models.</p></div><span className="lv-badge">{snapshot.classMapping??'starter-five-v1'}</span></div>
 <div className="lv-card"><div className="lvt-import"><label>Baseline<select value={baseline?.id??''} onChange={e=>setBaselineId(e.target.value)}>{evaluations.map(e=><option key={e.id} value={e.id}>{e.modelVersion} · {new Date(e.createdAt).toLocaleDateString()}</option>)}</select></label><label>Candidate<select value={candidate.id} onChange={e=>setCandidateId(e.target.value)}>{evaluations.map(e=><option key={e.id} value={e.id}>{e.modelVersion} · {new Date(e.createdAt).toLocaleDateString()}</option>)}</select></label><label>Gender category<select value={gender} onChange={e=>setGender(e.target.value)}><option value="">All categories</option>{choices('gender').map(v=><option key={v}>{v}</option>)}</select></label><label>Playing level<select value={level} onChange={e=>setLevel(e.target.value)}><option value="">All levels</option>{choices('level').map(v=><option key={v}>{v}</option>)}</select></label></div>
 {!comparing&&<p className="lv-note">Showing one model. Select two different evaluations of this snapshot to measure change.</p>}
 {result.error&&<p role="alert">{result.error}</p>}
 {d&&<><div className="lvt-stats"><div><strong>{d.candidate.coverage.evaluated} / {d.total}</strong><span>Candidate coverage</span></div><div><strong>{pct(d.candidate.metrics.accuracy)}</strong><span>Candidate accuracy · available clips</span></div><div><strong>{comparing?delta(d.common.accuracyDelta):'—'}</strong><span>Accuracy change · {d.common.count} common clips</span></div><div><strong>{comparing?delta(d.common.macroF1Delta):pct(d.candidate.metrics.macroF1)}</strong><span>{comparing?'Macro F1 change · common clips':'Macro F1 · represented classes'}</span></div></div>
 {comparing&&<p>Baseline coverage: {d.baseline.coverage.evaluated} / {d.total}. Candidate coverage: {d.candidate.coverage.evaluated} / {d.total}. Common examples: {d.common.count}.</p>}
 {d.total===0?<p className="lv-note">No test clips match these filters. Choose another category or level to inspect its results.</p>:!d.candidate.coverage.complete&&<p className="lv-note">Incomplete coverage. Skipped clips remain in the denominator; a higher score on fewer clips does not establish an improvement.</p>}
 <h4>{comparing?'Class comparison on common clips':'Performance by class'}</h4><ClassScores metrics={comparing?d.common.candidate:d.candidate.metrics} baseline={d.common.baseline} comparing={comparing}/>
 <p className="lvt-footnote">Macro F1 averages classes with reference examples. Small groups and absent classes cannot establish quality. This measures classification at supplied contacts, not box accuracy or missed shots.</p>
 </>}
 </div>
 {d&&<><div className="lvt-grid lvt-section"><Slices title="Performance by gender category" rows={d.slices.gender} comparing={comparing}/><Slices title="Performance by playing level" rows={d.slices.level} comparing={comparing}/></div><section className="lv-card lvt-section"><h4>Most confused classes · candidate</h4>{d.candidate.metrics.confusion.length?<table className="lvt-table"><thead><tr><th>Reference label</th><th>Predicted as</th><th>Clips</th></tr></thead><tbody>{d.candidate.metrics.confusion.slice(0,12).map(c=><tr key={`${c.actual}:${c.predicted}`}><th scope="row">{c.actual}</th><td>{c.predicted}</td><td>{c.count}</td></tr>)}</tbody></table>:<p>{d.candidate.metrics.evaluated?'No classification differences in these predictions.':'No evaluated clips in this selection.'}</p>}<p className="lvt-footnote">Legacy snapshots without frozen level/gender metadata appear as unknown. Create a new snapshot to preserve linked match metadata; earlier evaluations remain unchanged.</p></section></>}
 </section>
}
