import {classesForMapping, trainingClass} from './training'

export type EvaluationSample = {
  id: string
  matchId: string
  shot: string
  datasetMetadata?: {gender?: string | null; level?: string | null} | null
}
export type EvaluationSnapshot = {
  id: string
  sha256?: string
  classMapping?: string
  samples: EvaluationSample[]
  split: Record<string, string>
}
export type EvaluationPrediction = {annotationId: string; shot: string; confidence: number}
export type SavedEvaluationResult = {annotationId: string; predicted: string; confidence: number}
export type ComparableEvaluation = {
  id?: string
  modelVersion?: string
  snapshotId: string
  snapshotSha256?: string
  classMapping?: string
  predictions?: EvaluationPrediction[]
  results?: SavedEvaluationResult[]
}
export type ComparisonFilters = {gender?: string; level?: string}
export type ClassMetrics = {
  name: string; support: number; predicted: number; tp: number; fp: number; fn: number
  precision: number | null; recall: number | null; f1: number | null
}
export type ComparisonMetrics = {
  evaluated: number; accuracy: number | null; macroF1: number | null
  classes: ClassMetrics[]
  confusion: {actual: string; predicted: string; count: number}[]
}
export type CandidateComparison = {
  id: string | null; modelVersion: string | null
  coverage: {total: number; evaluated: number; rate: number | null; complete: boolean}
  metrics: ComparisonMetrics
}
export type CommonComparison = {
  annotationIds: string[]; count: number
  baseline: ComparisonMetrics; candidate: ComparisonMetrics
  accuracyDelta: number | null; macroF1Delta: number | null
}
export type ComparisonSlice = {
  value: string; total: number
  baseline: CandidateComparison; candidate: CandidateComparison; common: CommonComparison
}
export type EvaluationComparison = {
  snapshotId: string; classMapping: string; filters: ComparisonFilters; total: number
  baseline: CandidateComparison; candidate: CandidateComparison; common: CommonComparison
  slices: {gender: ComparisonSlice[]; level: ComparisonSlice[]}
}

const mappings = ['starter-five-v1', 'starter-six-v2', 'starter-eight-v3']
type Result = {annotationId: string; actual: string; predicted: string}
const divide = (numerator: number, denominator: number) => denominator ? numerator / denominator : null
const difference = (candidate: number | null, baseline: number | null) => candidate === null || baseline === null ? null : candidate - baseline
const metadataValue = (sample: EvaluationSample, dimension: 'gender' | 'level') => {
  const value = sample.datasetMetadata?.[dimension]
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : 'unknown'
}

function verifiedResults(snapshot: EvaluationSnapshot, evaluation: ComparableEvaluation, classMapping: string, samples: Map<string, EvaluationSample>): Map<string, Result> {
  if (evaluation.snapshotId !== snapshot.id) throw Error('Compare evaluations from the same saved snapshot.')
  if (evaluation.classMapping !== undefined && evaluation.classMapping !== classMapping) throw Error('Both evaluations must use the snapshot’s class mapping.')
  if (evaluation.snapshotSha256 !== undefined && evaluation.snapshotSha256 !== snapshot.sha256) throw Error('Evaluation hash does not match the saved snapshot.')
  if (evaluation.predictions !== undefined && evaluation.results !== undefined) throw Error('Provide either predictions or saved results, not both.')
  const predictions = evaluation.predictions ?? evaluation.results?.map(row => ({annotationId: row.annotationId, shot: row.predicted, confidence: row.confidence}))
  if (!Array.isArray(predictions) || predictions.length > 100000) throw Error('Provide predictions or saved evaluation results.')
  const classes = classesForMapping(classMapping), results = new Map<string, Result>()
  for (const prediction of predictions) {
    const sample = samples.get(prediction?.annotationId)
    if (!sample || results.has(prediction.annotationId) || !classes.includes(prediction.shot) || !Number.isFinite(prediction.confidence) || prediction.confidence < 0 || prediction.confidence > 1) {
      throw Error('Each prediction needs a unique held-out annotation ID, a supported class and confidence from 0 to 1.')
    }
    // Never trust imported actual/correct/aggregate metrics or labels from another run.
    results.set(sample.id, {annotationId: sample.id, actual: trainingClass(sample.shot, classMapping), predicted: prediction.shot})
  }
  return results
}

function metrics(results: Result[], classes: string[]): ComparisonMetrics {
  const perClass = classes.map(name => {
    const tp = results.filter(row => row.actual === name && row.predicted === name).length
    const fp = results.filter(row => row.actual !== name && row.predicted === name).length
    const fn = results.filter(row => row.actual === name && row.predicted !== name).length
    return {name, support: tp + fn, predicted: tp + fp, tp, fp, fn, precision: divide(tp, tp + fp), recall: divide(tp, tp + fn), f1: divide(2 * tp, 2 * tp + fp + fn)}
  })
  // Macro F1 is over classes with human-label support; unsupported classes remain visible.
  const supported = perClass.filter(row => row.support > 0)
  const confusion = new Map<string, {actual: string; predicted: string; count: number}>()
  for (const row of results) {
    if (row.actual === row.predicted) continue
    const key = `${row.actual}\u0000${row.predicted}`, pair = confusion.get(key)
    if (pair) pair.count++
    else confusion.set(key, {actual: row.actual, predicted: row.predicted, count: 1})
  }
  return {
    evaluated: results.length,
    accuracy: divide(results.filter(row => row.actual === row.predicted).length, results.length),
    macroF1: divide(supported.reduce((sum, row) => sum + (row.f1 ?? 0), 0), supported.length),
    classes: perClass,
    confusion: [...confusion.values()].sort((a, b) => b.count - a.count || a.actual.localeCompare(b.actual) || a.predicted.localeCompare(b.predicted)),
  }
}

function compareSubset(samples: EvaluationSample[], baseline: ComparableEvaluation, candidate: ComparableEvaluation, baselineResults: Map<string, Result>, candidateResults: Map<string, Result>, classes: string[]) {
  const summarize = (evaluation: ComparableEvaluation, results: Map<string, Result>): CandidateComparison => {
    const rows = samples.flatMap(sample => {const result = results.get(sample.id); return result ? [result] : []})
    return {id: evaluation.id ?? null, modelVersion: evaluation.modelVersion ?? null, coverage: {total: samples.length, evaluated: rows.length, rate: divide(rows.length, samples.length), complete: samples.length > 0 && rows.length === samples.length}, metrics: metrics(rows, classes)}
  }
  const annotationIds = samples.filter(sample => baselineResults.has(sample.id) && candidateResults.has(sample.id)).map(sample => sample.id).sort()
  const baselineCommon = metrics(annotationIds.map(id => baselineResults.get(id)!), classes)
  const candidateCommon = metrics(annotationIds.map(id => candidateResults.get(id)!), classes)
  const common: CommonComparison = {
    annotationIds, count: annotationIds.length, baseline: baselineCommon, candidate: candidateCommon,
    accuracyDelta: difference(candidateCommon.accuracy, baselineCommon.accuracy),
    macroF1Delta: difference(candidateCommon.macroF1, baselineCommon.macroF1),
  }
  return {total: samples.length, baseline: summarize(baseline, baselineResults), candidate: summarize(candidate, candidateResults), common}
}

/** Compare immutable human labels. Metrics concern classification only, not box IoU or contact detection. */
export function compareEvaluations(snapshot: EvaluationSnapshot, baseline: ComparableEvaluation, candidate: ComparableEvaluation, filters: ComparisonFilters = {}): EvaluationComparison {
  // Legacy evaluations did not store their mapping; their exact saved snapshot is authoritative.
  const classMapping = snapshot.classMapping ?? 'starter-five-v1'
  if (!mappings.includes(classMapping)) throw Error('Unsupported snapshot class mapping.')
  if (!snapshot.id || !Array.isArray(snapshot.samples) || !snapshot.split) throw Error('Choose a valid saved snapshot.')
  const allIds = new Set<string>()
  for (const sample of snapshot.samples) {
    if (!sample.id || allIds.has(sample.id)) throw Error('Snapshot annotation IDs must be unique.')
    allIds.add(sample.id)
  }
  const heldOut = snapshot.samples.filter(sample => snapshot.split[sample.matchId] === 'test')
  if (!heldOut.length) throw Error('This snapshot has no held-out test match.')
  const classes = classesForMapping(classMapping)
  if (heldOut.some(sample => !classes.includes(trainingClass(sample.shot, classMapping)))) throw Error('The saved human labels are outside this snapshot’s class mapping.')
  const byId = new Map(heldOut.map(sample => [sample.id, sample]))
  // Validate complete imported runs before filtering so a slice cannot hide leakage or duplicate IDs.
  const baselineResults = verifiedResults(snapshot, baseline, classMapping, byId)
  const candidateResults = verifiedResults(snapshot, candidate, classMapping, byId)
  const normalizedFilters: ComparisonFilters = {}
  for (const dimension of ['gender', 'level'] as const) {
    const value = filters[dimension]
    if (value !== undefined) {
      if (typeof value !== 'string' || !value.trim() || value.length > 100) throw Error('Use a nonempty metadata filter.')
      normalizedFilters[dimension] = value.trim().toLowerCase()
    }
  }
  const selected = heldOut.filter(sample => (['gender', 'level'] as const).every(dimension => normalizedFilters[dimension] === undefined || metadataValue(sample, dimension) === normalizedFilters[dimension]))
  const summarize = (samples: EvaluationSample[]) => compareSubset(samples, baseline, candidate, baselineResults, candidateResults, classes)
  const slices = (dimension: 'gender' | 'level'): ComparisonSlice[] => [...new Set(selected.map(sample => metadataValue(sample, dimension)))].sort().map(value => ({value, ...summarize(selected.filter(sample => metadataValue(sample, dimension) === value))}))
  return {snapshotId: snapshot.id, classMapping, filters: normalizedFilters, ...summarize(selected), slices: {gender: slices('gender'), level: slices('level')}}
}
