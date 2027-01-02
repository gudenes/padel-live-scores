import { requireRevision } from './protected-revision'
import { isDeepStrictEqual as same } from 'node:util'
import { validateJobSetup } from '@/lib/lab-vision-jobs'
import { validateViewerManifest } from '@/lib/lab-vision-results'
import type { VideoSetup } from '@/lib/scouting/video-setup'
import type { Report } from './report'
import { ImportError, requireField, sha } from './standard14'

export type TrackingTarget = {
  status: string
  has_scout: boolean
  file_name: string
  byte_size: string
  duration_seconds: number
  broadcast_offset: number
  object_key: string
  job_id?: string
  calibration_setup?: unknown
  native_owner?: boolean
  busy: boolean
  sole_predecessor: boolean | null
  setup?: VideoSetup & { analysisSeconds: number; includeBallTracking: boolean }
  manifest?: unknown
}

// The private receipt pins the old job, including its original calibration and clock.
// PostgreSQL jsonb does not preserve the order of object keys. Array order matters.
export function predecessorHash(value: unknown) {
  return sha(
    JSON.stringify(value, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]]))
        : v
    )
  )
}

// Check both before reading the viewer and again against the locked upload and jobs.
export function checkTrackingTarget(report: Report, row: TrackingTarget, pin?: unknown) {
  const local = report.evidence?.delivery.local
  // Legacy anchors and upload offsets can differ. The exact approved job is
  // retained. Its calibration is never used for the replacement's video clock.
  if (report.evidence?.delivery.protectedParent !== undefined) {
    const target = requireRevision(report)
    const prior = target.predecessor
    requireField(row.has_scout && row.native_owner && row.busy && row.job_id === prior.jobId &&
      report.jobId !== prior.jobId && Number(row.broadcast_offset) === prior.broadcastOffset &&
      row.calibration_setup && predecessorHash(row.calibration_setup) === target.calibrationSHA256 &&
      row.setup && predecessorHash(row.setup) === prior.setupSHA256 &&
      row.manifest && predecessorHash(row.manifest) === prior.manifestSHA256 && same(pin, prior),
      'Check the protected recording, calibration and previous tracking.')
    return { ...prior, clock: 'source-video-seconds' as const }
  }
  if (pin === undefined) {
    requireField(
      Number(row.broadcast_offset) === 0 && (!local || (!row.job_id && !row.busy)),
      'The upload clock changed or tracking already exists. No job was replaced.'
    )
    return
  }

  const old = row.setup
  requireField(
    local && report.evidence?.delivery.parent && report.file.includeBallTracking === true &&
      row.sole_predecessor === true && row.busy && row.job_id && row.job_id !== report.jobId &&
      old && row.manifest && old.includeBallTracking === false && !old.scoutingAnchor &&
      old.recording === 'broadcast' && old.recording === report.file.recording &&
      old.offset === row.broadcast_offset && old.duration === row.duration_seconds &&
      old.duration === report.duration && old.matchStart > 0 &&
      Number.isFinite(old.analysisSeconds) && old.analysisSeconds > 0 && old.analysisSeconds < report.duration &&
      same(old.playerNames, report.players.map(p => p.name)),
    'Check the previous analysis, recording and player links before adding full tracking.'
  )
  const expected = {
    jobId: row.job_id,
    broadcastOffset: row.broadcast_offset,
    matchStart: old.matchStart,
    analysisSeconds: old.analysisSeconds,
    setupSHA256: predecessorHash(old),
    manifestSHA256: predecessorHash(row.manifest),
    clock: 'source-video-seconds',
  }
  requireField(same(pin, expected), 'The previous tracking or its clock differs from the receipt.')
  try {
    validateJobSetup(old, {
      file_name: row.file_name,
      byte_size: Number(row.byte_size),
      duration_seconds: row.duration_seconds,
      roster_ids: report.players.map(p => p.id),
    })
    // Also rejects ball or racket engines on a job that did not request them.
    validateViewerManifest(row.manifest, old)
  } catch {
    throw new ImportError('The previous calibration or viewer is inconsistent with this recording.')
  }
  return expected
}
