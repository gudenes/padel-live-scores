import { guide, isGuide, tracking } from './guide-metrics'
import {
  columnLabel,
  per100Digits,
  metrics,
  metricValue,
  groups,
  type MetricKey,
  type PlayerSummary,
} from './player-metrics'
import type { Person } from './model'

// Rank already exists as a player field. The W–L record is a pair of numbers;
// its scalar alternatives are wins, losses and win rate.
export type FilterMetric = Exclude<MetricKey, 'rank' | 'record'>
export function filterMetric(field: string): field is FilterMetric {
  return field !== 'rank' && field !== 'record' && Object.hasOwn(metrics, field)
}
export const metricSections = groups.map((g) => ({ ...g, keys: g.keys.filter(filterMetric) }))
export function metricUnit(key: FilterMetric) {
  if (isGuide(key)) {
    const unit = guide[key].unit
    return unit === 'count' || unit === 'rate' || unit === 'min' ? '' : unit
  }
  const format = metrics[key].format
  return format === 'form' || format === 'rate' ? '%' : format === 'minutes' ? 'min' : ''
}

export function metricHint(key: FilterMetric) {
  if (key === 'M21')
    return 'Intended targets are unavailable. This rule can only check whether a target was recorded.'
  if (isGuide(key) && tracking(key)) return 'Barcelona Finals 2026 tracking only. ' + guide[key].rule
  return isGuide(key) ? guide[key].rule : metrics[key].help
}
export function metricLabel(key: FilterMetric) {
  return (isGuide(key) ? key + ' · ' : '') + columnLabel(key)
}
export function filterError(key: FilterMetric, input: string) {
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(input) || !Number.isFinite(Number(input)))
    return 'Enter a number for ' + metrics[key].label + '.'
  const value = Number(input)
  const negative = ['impact', 'balance', 'M02', 'M09', 'M15', 'M25', 'M40', 'M45'].includes(key)
  if (metricUnit(key) === '%' && (value < 0 || value > 100)) return 'Enter a percentage from 0 to 100.'
  if (metricUnit(key) === 'pp' && Math.abs(value) > 100)
    return 'Enter a difference from −100 to 100 percentage points.'
  if (!negative && value < 0) return 'Enter a non-negative value for ' + metrics[key].label + '.'
  if (
    (metrics[key].format === 'count' || (isGuide(key) && guide[key].unit === 'count')) &&
    !Number.isSafeInteger(value)
  )
    return 'Enter a whole number for ' + metrics[key].label + '.'
  return null
}
export type FilterSample = { summary: PlayerSummary; total: number; recent: boolean[] }
// Compare the same rounded number that the table displays. A player showing
// 49.95% rounded to 50.0% must pass an inclusive 50% rule.
export function filterValue(key: FilterMetric, person: Person, sample?: FilterSample) {
  if (!sample) return null
  const v = metricValue(key, [person], sample.summary, sample.total, sample.recent)
  if (v === null) return null
  if (isGuide(key))
    return Number(
      v.toFixed(guide[key].unit === 'count' ? 0 : ['×', 'm/s', 'shots'].includes(guide[key].unit) ? 2 : 1),
    )
  switch (metrics[key].format) {
    case 'rate':
    case 'form':
    case 'per100':
      return Number((v * 100).toFixed(per100Digits(key)))
    case 'decimal':
      return Number(v.toFixed(1))
    case 'minutes':
      return Math.round(v)
    default:
      return v
  }
}
