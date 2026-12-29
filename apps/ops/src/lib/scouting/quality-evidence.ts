import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { ultraCoverage } from './ultra-coverage'
import { sealedQuality } from './sealed-quality'
import type { QualityRow } from './data-quality'

const digest = (body: string | Buffer) => createHash('sha256').update(body).digest('hex')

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

export type QualityArchive = {
  archive_gzip: Buffer
  archive_sha256: string
  freeze_sha256: string
  parent_sha256: string | null
}

// The import freezes the reviewed parent inside its own immutable archive.
// The current research report can have a different revision or different calls.
export function archivedQuality(matchId: string, row: QualityArchive) {
  if (digest(row.archive_gzip) !== row.archive_sha256) throw Error('Invalid archive')
  const archive = JSON.parse(gunzipSync(row.archive_gzip, { maxOutputLength: 64_000_000 }).toString())
  if (archive.version !== 1 || archive.packet?.format !== 'labvision-ultra/1.4' ||
      archive.packet.digest !== row.freeze_sha256 || digest(archive.packet.manifest) !== row.freeze_sha256)
    throw Error('Invalid import receipt')
  const bytes = gunzipSync(Buffer.from(archive.packet.files['chart.json'], 'base64'), { maxOutputLength: 12_000_000 })
  if (digest(bytes) !== JSON.parse(archive.packet.manifest).sums['chart.json']) throw Error('Invalid frozen chart')
  const chart = JSON.parse(bytes.toString())
  if (chart.matchId !== matchId || chart.version !== '1.4') throw Error('Invalid chart identity')
  if (!row.parent_sha256 && !archive.original && !chart.delivery?.parent) {
    const reviews = sealedQuality(chart)
    return { coverage: ultraCoverage(chart, []), sample: reviews ? sampleRows(reviews) : [] }
  }
  const parent = JSON.parse(archive.original.research)
  if (chart.delivery?.parent?.freeze !== row.parent_sha256 ||
      chart.delivery.parent.digest !== digest(archive.original.research) ||
      parent.matchId !== matchId || parent.format !== 'labvision-ultra/research-1.4' ||
      parent.freeze !== row.parent_sha256 || digest(parent.manifest) !== row.parent_sha256)
    throw Error('Invalid review receipt')

  return { coverage: ultraCoverage(chart, parent.held), sample: sampleRows(parent.reviews) }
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
