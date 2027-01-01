import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { archivedReviewWindows, recordingCoverage } from './coverage-detail'
import { ultraCoverage } from './ultra-coverage'
import { sealedQuality } from './sealed-quality'
import { reviewedBatch, type ReviewedChart } from '../lab-vision/ultra/reviewed-batch'
import { sampleRows } from './sample-rows'
export { sampleRows }

const digest = (body: string | Buffer) => createHash('sha256').update(body).digest('hex')

export type QualityArchive = {
  archive_gzip: Buffer
  archive_sha256: string
  freeze_sha256: string
  parent_sha256: string | null
}

// Validate the signed chart in full before adjusting the displayed minutes.
function reviewedDisplay(chart: ReviewedChart, receipt: string) {
  const result = reviewedBatch(chart)
  const windows = archivedReviewWindows(receipt, chart.windows)
  if (windows !== chart.windows) {
    result.coverage.recording = recordingCoverage(windows, chart.source.duration, chart.fullCoverage)
  }
  return result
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
  if (chart.officeReview && !row.parent_sha256 && !archive.original && !chart.delivery?.parent) return reviewedDisplay(chart, row.freeze_sha256)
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

  if (chart.officeReview) return reviewedDisplay(chart, row.freeze_sha256)
  return { coverage: ultraCoverage(chart, parent.held), sample: sampleRows(parent.reviews) }
}
