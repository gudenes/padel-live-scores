import { createHash } from 'node:crypto'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { z } from 'zod'
import { videoStorage } from '@/lib/match-video-storage'
import { videoUuid } from '@/lib/scouting/match-video'
import type { Entry } from './catalog'
import type { verifiedCamera } from './reel-model'

export type SourceKey = Pick<Entry, 'video' | 'revision' | 'id'>
export type ReelSource = {
  bytes: number
  points: number
  load: (point: number) => Promise<{ raw: Parameters<typeof verifiedCamera>[0]; mask: Buffer }>
}

export const calibration = z.object({
  version: z.literal(1),
  matchId: z.string().regex(videoUuid),
  uploadId: z.string().regex(videoUuid),
  reportRevision: z.int().positive(),
  sourceWidth: z.literal(1920),
  sourceHeight: z.literal(1080),
  fps: z.literal(30),
  bytes: z.int().positive(),
  points: z.int().min(1).max(1000),
})
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const publication = calibration.extend({ mask: digest, cameras: z.array(digest).max(1000) })
export const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')
export const prefix = ({ id, video, revision }: SourceKey) =>
  'shot-reels/v1/' + id + '/' + video + '/' + revision + '/'
export function matches(meta: z.infer<typeof calibration>, entry: SourceKey) {
  return meta.matchId === entry.id && meta.uploadId === entry.video && meta.reportRevision === entry.revision
}
export const maxAssetBytes = 2 * 1024 * 1024
type Storage = ReturnType<typeof videoStorage>
export async function readObject({ client, Bucket }: Storage, Key: string, limit: number, timeout = 8000) {
  const obj = await client.send(new GetObjectCommand({ Bucket, Key }), {
    abortSignal: AbortSignal.timeout(timeout),
  })
  if (!obj.Body || !obj.ContentLength || obj.ContentLength > limit) {
    await obj.Body?.transformToWebStream().cancel()
    throw Error('Invalid reel asset size')
  }
  const bytes = Buffer.from(await obj.Body.transformToByteArray())
  if (bytes.length !== obj.ContentLength) throw Error('Incomplete reel asset')
  return bytes
}

// The manifest is written last. Keys for individual assets come only from the
// validated manifest, never from query parameters or caller-supplied paths.
export async function publishedReel(entry: SourceKey): Promise<ReelSource | null> {
  const storage = videoStorage(),
    base = prefix(entry)
  let buffer: Buffer
  try {
    buffer = await readObject(storage, base + 'manifest.json', 100_000, 1800)
  } catch (e) {
    if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null
    throw e
  }
  const meta = publication.parse(JSON.parse(buffer.toString('utf8')))
  if (!matches(meta, entry) || meta.cameras.length !== meta.points) return null
  async function asset(sha: string) {
    const bytes = await readObject(storage, base + sha, maxAssetBytes)
    if (hash(bytes) !== sha) throw Error('Incorrect reel asset')
    return bytes
  }
  return {
    bytes: meta.bytes,
    points: meta.points,
    async load(n) {
      const sha = meta.cameras[n - 1]
      if (!sha) throw Error('Unknown point')
      const [json, mask] = await Promise.all([asset(sha), asset(meta.mask)])
      return { raw: JSON.parse(json.toString('utf8')), mask }
    },
  }
}
