import { requireField, sha } from './standard14'

export type SupplementalBall = {
  policy: 'supplemental-ball-v1'
  requested: false
  measured: true
  reviewed: true
  track: string
  viewer: string
  chunk: string
}

type Sample = { t?: number; court?: unknown[]; detections?: unknown[] }

// A chart may retain a non-ball request while the linked Fast Lite recording
// has additional measurements. Prove this against the server's receipt and a
// measured viewer chunk, independent of the flags supplied in the chart.
export async function verifySupplementalBall(
  proof: SupplementalBall,
  requested: unknown,
  receipt: {
    trackSHA256: string
    setup: { includeBallTracking?: boolean; duration: number }
    viewer: { assets: { file: string; sha256: string; size: number }[] }
  },
  manifestBytes: Buffer,
  get: (name: string, limit: number) => Promise<Buffer>
) {
  requireField(
    requested === false && receipt.setup.includeBallTracking === true &&
      proof?.policy === 'supplemental-ball-v1' && proof.requested === false &&
      proof.measured === true && proof.reviewed === true &&
      proof.track === receipt.trackSHA256 && proof.viewer === sha(manifestBytes) &&
      typeof proof.chunk === 'string' && /^\d{3,4}\.json$/.test(proof.chunk),
    'Verify the additional ball tracking against the original request and recording.'
  )
  const asset = receipt.viewer.assets.find(a => a.file === proof.chunk)
  requireField(asset, 'The sample is missing from the measured viewer.')
  const chunk = await get('viewer/' + asset.file, 24 * 1024 * 1024)
  requireField(
    chunk.length === asset.size && sha(chunk) === asset.sha256,
    'The ball tracking sample changed.'
  )
  const { ball, rackets } = JSON.parse(chunk.toString('utf8'))
  const start = parseInt(asset.file, 10) * 60
  const timed = (sample: Sample) => typeof sample?.t === 'number' && sample.t >= start &&
    sample.t < start + 60 && sample.t <= receipt.setup.duration
  requireField(
    Array.isArray(ball) && ball.some((p: Sample) =>
      timed(p) && Array.isArray(p.court) && p.court.length === 2 && p.court.every(Number.isFinite)
    ) &&
      Array.isArray(rackets) && rackets.some((p: Sample) =>
        timed(p) && Array.isArray(p.detections) && p.detections.length > 0
      ),
    'Check the measured ball and racket sample.'
  )
  return proof
}
