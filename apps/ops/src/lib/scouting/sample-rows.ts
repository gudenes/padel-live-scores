import type { QualityRow } from './data-quality'

const rallyFields = {
  winner: 'Winning pair',
  outcome: 'Ending type',
  final: 'Final shot',
  count: 'Contact count',
  shot: 'Shot type',
  side: 'Forehand or backhand',
  smashCount: 'Smash count',
}
const openingFields = {
  servePlacement: 'Serve direction',
  returnDirection: 'Return direction',
  returnTechnique: 'Return technique',
}

type SampleMetric = { matched?: number; agree?: number; total?: number; comparable?: number }
export function sampleRows(reviews: Record<'openings' | 'rallies', { metrics: Record<string, SampleMetric> }>) {
  const sample: QualityRow[] = []
  for (const [section, fields] of [['rallies', rallyFields], ['openings', openingFields]] as const) {
    const metrics = reviews[section].metrics
    for (const [key, label] of Object.entries(fields)) {
      const row = metrics[key]
      if (!row) continue
      const known = row.matched ?? row.agree
      const total = row.total ?? row.comparable
      if (known === undefined || total === undefined || !Number.isSafeInteger(known) || !Number.isSafeInteger(total) || known < 0 || known > total)
        throw Error('Invalid review counts')
      if (total) sample.push({ label, known, total })
    }
  }
  return sample
}
