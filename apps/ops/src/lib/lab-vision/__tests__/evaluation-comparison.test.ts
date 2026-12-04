import {describe, expect, it} from 'vitest'
import {compareEvaluations, type ComparableEvaluation, type EvaluationSnapshot} from '../evaluation-comparison'

const snapshot: EvaluationSnapshot = {
  id:'snapshot',sha256:'frozen-hash',classMapping:'starter-eight-v3',
  split:{training:'train',test:'test'},
  samples:[
    {id:'training',matchId:'training',shot:'Volley'},
    {id:'a',matchId:'test',shot:'Groundstroke',datasetMetadata:{gender:'women',level:'professional'}},
    {id:'b',matchId:'test',shot:'Groundstroke',datasetMetadata:{gender:'women',level:'professional'}},
    {id:'c',matchId:'test',shot:'Lob',datasetMetadata:{gender:'men',level:'amateur'}},
    {id:'d',matchId:'test',shot:'Volley'},
  ],
}
const prediction = (annotationId:string,shot:string) => ({annotationId,shot,confidence:.8})
const evaluation = (id:string,predictions:ComparableEvaluation['predictions']):ComparableEvaluation => ({id,modelVersion:id,snapshotId:snapshot.id,snapshotSha256:snapshot.sha256,classMapping:snapshot.classMapping,predictions})

describe('Comparable evaluation metrics', () => {
  it('recomputes precision, recall, F1 and confusion from the frozen human labels', () => {
    const baseline = evaluation('baseline',[prediction('a','Groundstroke'),prediction('b','Lob'),prediction('c','Lob'),prediction('d','Volley')])
    const candidate = evaluation('candidate',[prediction('a','Groundstroke'),prediction('b','Groundstroke'),prediction('c','Groundstroke'),prediction('d','Volley')])
    const result = compareEvaluations(snapshot,baseline,candidate)
    expect(result.baseline.metrics.accuracy).toBe(.75)
    expect(result.baseline.metrics.classes.find(row => row.name==='Groundstroke')).toMatchObject({support:2,predicted:1,tp:1,fp:0,fn:1,precision:1,recall:.5})
    expect(result.baseline.metrics.classes.find(row => row.name==='Groundstroke')?.f1).toBeCloseTo(2/3)
    expect(result.candidate.metrics.classes.find(row => row.name==='Groundstroke')).toMatchObject({support:2,predicted:3,tp:2,fp:1,fn:0,recall:1})
    expect(result.candidate.metrics.classes.find(row => row.name==='Lob')).toMatchObject({support:1,predicted:0,precision:null,recall:0,f1:0})
    expect(result.candidate.metrics.classes.find(row => row.name==='Contrapared')).toMatchObject({support:0,predicted:0,precision:null,recall:null,f1:null})
    expect(result.baseline.metrics.confusion).toEqual([{actual:'Groundstroke',predicted:'Lob',count:1}])
    expect(result.common.count).toBe(4)
    expect(result.common.accuracyDelta).toBe(0)
  })

  it('compares identical evaluated IDs while retaining each run’s full coverage', () => {
    const baseline=evaluation('baseline',[prediction('a','Groundstroke'),prediction('b','Lob'),prediction('c','Lob')])
    const candidate=evaluation('candidate',[prediction('b','Groundstroke'),prediction('d','Volley')])
    const result=compareEvaluations(snapshot,baseline,candidate)
    expect(result.baseline.coverage).toEqual({total:4,evaluated:3,rate:.75,complete:false})
    expect(result.candidate.coverage).toEqual({total:4,evaluated:2,rate:.5,complete:false})
    expect(result.common.annotationIds).toEqual(['b'])
    expect(result.common.baseline.accuracy).toBe(0)
    expect(result.common.candidate.accuracy).toBe(1)
    expect(result.common.accuracyDelta).toBe(1)
  })

  it('ignores saved actual, correct and aggregate metrics rather than accepting a forged improvement', () => {
    const baseline=evaluation('baseline',[prediction('a','Groundstroke')])
    const candidate={id:'candidate',snapshotId:'snapshot',results:[{annotationId:'a',actual:'Lob',predicted:'Lob',confidence:.8,correct:true}],accuracy:1}
    const result=compareEvaluations(snapshot,baseline,candidate)
    expect(result.candidate.metrics.accuracy).toBe(0)
    expect(result.common.accuracyDelta).toBe(-1)
    expect(result.candidate.metrics.confusion).toEqual([{actual:'Groundstroke',predicted:'Lob',count:1}])
  })

  it('returns no claimed improvement when runs have no common examples or filters select none', () => {
    const baseline=evaluation('baseline',[prediction('a','Groundstroke')])
    const candidate=evaluation('candidate',[prediction('b','Groundstroke')])
    const result=compareEvaluations(snapshot,baseline,candidate)
    expect(result.common).toMatchObject({annotationIds:[],count:0,accuracyDelta:null,macroF1Delta:null})
    expect(result.common.baseline.accuracy).toBeNull()
    const filtered=compareEvaluations(snapshot,baseline,candidate,{gender:'mixed'})
    expect(filtered.total).toBe(0)
    expect(filtered.baseline.coverage).toEqual({total:0,evaluated:0,rate:null,complete:false})
    expect(filtered.baseline.metrics.accuracy).toBeNull()
  })

  it('slices and filters using frozen metadata, with unknown as a visible fallback', () => {
    const run=evaluation('model',[prediction('a','Groundstroke'),prediction('b','Groundstroke'),prediction('c','Lob'),prediction('d','Volley')])
    const result=compareEvaluations(snapshot,run,run)
    expect(result.slices.gender.map(slice=>[slice.value,slice.total])).toEqual([['men',1],['unknown',1],['women',2]])
    expect(result.slices.level.map(slice=>[slice.value,slice.total])).toEqual([['amateur',1],['professional',2],['unknown',1]])
    const filtered=compareEvaluations(snapshot,run,run,{gender:' Women ',level:'PROFESSIONAL'})
    expect(filtered.total).toBe(2)
    expect(filtered.common.annotationIds).toEqual(['a','b'])
    expect(compareEvaluations(snapshot,run,run,{gender:'unknown'}).common.annotationIds).toEqual(['d'])
  })

  it('supports empty prediction coverage without inventing performance', () => {
    const result=compareEvaluations(snapshot,evaluation('baseline',[]),evaluation('candidate',[]))
    expect(result.baseline.coverage).toMatchObject({total:4,evaluated:0,rate:0,complete:false})
    expect(result.baseline.metrics.accuracy).toBeNull()
    expect(result.baseline.metrics.macroF1).toBeNull()
  })
})

describe('Evaluation comparison integrity', () => {
  const baseline=evaluation('baseline',[prediction('a','Groundstroke')])
  it('rejects different snapshots, class mappings and hashes', () => {
    for (const candidate of [
      {...baseline,snapshotId:'other'},
      {...baseline,classMapping:'starter-six-v2'},
      {...baseline,snapshotSha256:'modified'},
    ]) expect(()=>compareEvaluations(snapshot,baseline,candidate)).toThrow()
    expect(()=>compareEvaluations({...snapshot,classMapping:'future-mapping'},baseline,baseline)).toThrow()
  })

  it('rejects train leakage, duplicates and invalid predictions even outside the selected slice', () => {
    for (const predictions of [
      [prediction('training','Volley')],
      [prediction('a','Volley'),prediction('a','Volley')],
      [prediction('a','Bandeja')],
      [{...prediction('c','Lob'),confidence:NaN}],
      [{...prediction('c','Lob'),confidence:1.01}],
    ]) expect(()=>compareEvaluations(snapshot,baseline,evaluation('candidate',predictions),{gender:'women'})).toThrow()
    expect(()=>compareEvaluations({...snapshot,samples:[...snapshot.samples,snapshot.samples[1]]},baseline,baseline)).toThrow()
  })

  it('resolves old evaluation mappings only through their identical saved snapshot', () => {
    const oldSnapshot:EvaluationSnapshot={id:'legacy',samples:[{id:'smash',matchId:'test',shot:'Smash'}],split:{test:'test'}}
    const legacy:ComparableEvaluation={snapshotId:'legacy',results:[{annotationId:'smash',predicted:'Overhead',confidence:.9}]}
    const result=compareEvaluations(oldSnapshot,legacy,legacy)
    expect(result.classMapping).toBe('starter-five-v1')
    expect(result.common.baseline.accuracy).toBe(1)
    expect(result.common.baseline.classes.map(row=>row.name)).not.toContain('Smash')
    expect(()=>compareEvaluations(oldSnapshot,legacy,{...legacy,classMapping:'starter-eight-v3'})).toThrow()
    expect(()=>compareEvaluations({...oldSnapshot,classMapping:'starter-eight-v3'},legacy,legacy)).not.toThrow()
    expect(compareEvaluations({...oldSnapshot,classMapping:'starter-eight-v3'},legacy,legacy).common.baseline.accuracy).toBe(0)
  })

  it('does not mutate saved labels or candidate predictions', () => {
    const before=JSON.stringify({snapshot,baseline})
    compareEvaluations(snapshot,baseline,baseline)
    expect(JSON.stringify({snapshot,baseline})).toBe(before)
  })
})
