import 'server-only'
import { z } from 'zod'
import { pgPool } from '@/lib/db'
import { videoStorage } from '@/lib/match-video-storage'
import { validateViewerManifest } from '@/lib/lab-vision-results'
import { labCamera, viewerChunk } from './lab-camera'
import type { Entry, Point } from './catalog'
import { readObject, type SourceKey } from './reel-storage'
import type { CameraPath } from './reel-model'

const manifestFields = z.object({
  inverseHomography: z.array(z.array(z.number()).length(3)).length(3),
  sourceDimensions: z.tuple([z.number().positive(), z.number().positive()]),
  players: z.array(z.object({ id: z.string(), key: z.string() })).length(4),
  includeBallTracking: z.literal(true),
  chunks: z.int().positive().max(1440),
  end: z.number(),
  start: z.number(),
  duration: z.number(),
})
// Only cache the derived coordinates, never the source files. Re-authorize
// the exact recording and check the current publication before each use.
const paths = new Map<string, CameraPath>()
export async function savedLabCamera(
  key: SourceKey, point: Point, duration: number, players: Entry['players'],
): Promise<CameraPath | null> {
  const { rows } = await pgPool().query(
    `select j.id, j.setup, j.result->'viewer' as viewer, j.updated_at::text as version
     from lab_vision_jobs j join match_video_uploads v on v.id=j.video_id
     where j.video_id=$1 and v.match_id=$2 and v.match_kind='canonical' and v.status='ready'
       and j.status='complete' and j.result#>>'{viewer,manifest,includeBallTracking}'='true'
     order by (j.result#>>'{viewer,manifest,partial}')::boolean,
       (j.setup->>'analysisSeconds')::numeric desc nulls last, j.updated_at desc, j.id`,
    [key.video, key.id],
  )
  let failed = false
  for (const job of rows) {
    try {
      const { prefix, manifest } = job.viewer
      if (typeof prefix !== 'string' || !prefix.startsWith('analysis/' + job.id + '/') ||
          !/^analysis\/[\da-f-]+\/[\da-f-]+\/viewer\/$/.test(prefix)) throw Error('Invalid viewer prefix')
      const m = manifestFields.parse(validateViewerManifest(manifest, job.setup))
      const [width, height] = m.sourceDimensions
      if (Math.abs(width / height - 16 / 9) > .05 || Math.abs(m.duration - duration) > .1)
        throw Error('Incompatible LabVision source')
      if (point.end <= m.start || point.start >= m.end) continue
      const keys = players.map(p => m.players.find(v => v.id === p.id)?.key)
      if (keys.length !== 4 || keys.includes(undefined) || new Set(keys).size !== 4)
        throw Error('LabVision roster mismatch')
      const cacheKey = [prefix, job.version, key.revision, point.id, point.start, point.end].join(':')
      const cached = paths.get(cacheKey)
      if (cached) return cached
      const first = Math.floor(point.start / 60)
      const last = Math.min(m.chunks, Math.ceil(point.end / 60)) - 1
      if (last - first > 4) throw Error('Invalid rally duration')
      const storage = videoStorage()
      try {
        const chunks = []
        for (let i = first; i <= last; i++) {
          const file = prefix + String(i).padStart(3, '0') + '.json'
          const bytes = await readObject(storage, file, 24 * 1024 * 1024)
          const chunk = viewerChunk.parse(JSON.parse(bytes.toString('utf8')))
          if (chunk.ball.some(p => Math.floor(p.t / 60) !== i)) throw Error('Invalid tracking clock')
          chunks.push(chunk)
        }
        const path = labCamera(point, chunks, width, m.inverseHomography, keys as string[])
        if (path) {
          if (paths.size >= 128) paths.delete(paths.keys().next().value!)
          paths.set(cacheKey, path)
          return path
        }
      } finally {
        storage.client.destroy()
      }
    } catch {
      failed = true
    }
  }
  if (failed) throw Error('Could not verify the saved LabVision data')
  return null
}
