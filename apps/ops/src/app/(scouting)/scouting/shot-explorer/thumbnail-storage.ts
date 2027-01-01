import { z } from 'zod'
import { videoUuid } from '@/lib/scouting/match-video'
import { videoStorage } from '@/lib/match-video-storage'
import { hash, readObject } from './reel-storage'

export const frameKey = /^\d{1,5}-(?:\d{1,4}|cover)$/
export const picksSchema = z
  .array(
    z.object({
      number: z.int().positive().max(99999),
      title: z.string().trim().min(1).max(160),
    }),
  )
  .max(12)
export const thumbnailIndex = z.object({
  version: z.literal(1),
  video: z.string().regex(videoUuid),
  revision: z.int().positive(),
  picks: picksSchema,
  images: z.record(z.string().regex(frameKey), z.string().regex(/^[a-f0-9]{64}$/)),
})
export type ThumbnailIndex = z.infer<typeof thumbnailIndex>
export const indexLimit = 1024 * 1024
export const imageLimit = 512 * 1024
export const thumbnailPrefix = (video: string, revision: number) => `shot-frames/v1/${video}/${revision}/`

export function parseIndex(data: Buffer, video: string, revision: number) {
  if (data.length > indexLimit) throw Error('Oversized thumbnail index')
  const index = thumbnailIndex.parse(JSON.parse(data.toString('utf8')))
  if (
    index.video !== video ||
    index.revision !== revision ||
    !Object.keys(index.images).length ||
    index.picks.some((p) => !index.images[p.number + '-cover'])
  )
    throw Error('Incomplete or mismatched thumbnail index')
  return index
}

export function checkedImage(data: Buffer, digest: string) {
  if (!data.length || data.length > imageLimit || hash(data) !== digest) throw Error('Invalid thumbnail')
  return data
}

// Cache immutable data only, never permissions. Share concurrent reads across
// cards and evict failures immediately. A missing publication can appear later.
export function bounded<T>(capacity: number) {
  const values = new Map<string, Promise<T>>()
  return (key: string, read: () => Promise<T>) => {
    const hit = values.get(key)
    if (hit) return hit
    if (values.size >= capacity) values.delete(values.keys().next().value!)
    const pending = read().catch((error) => {
      if (values.get(key) === pending) values.delete(key)
      throw error
    })
    values.set(key, pending)
    return pending
  }
}
const indexes = bounded<ThumbnailIndex>(8)
const images = bounded<Buffer>(96)

export function remoteIndex(video: string, revision: number) {
  const key = thumbnailPrefix(video, revision) + 'manifest.json'
  return indexes(key, async () =>
    parseIndex(await readObject(videoStorage(), key, indexLimit, 2200), video, revision),
  )
}
export async function remoteImage(video: string, revision: number, key: string) {
  const index = await remoteIndex(video, revision)
  const digest = index.images[key]
  if (!frameKey.test(key) || !digest) throw Error('Unknown thumbnail')
  const object = thumbnailPrefix(video, revision) + digest + '.avif'
  return images(object, async () =>
    checkedImage(await readObject(videoStorage(), object, imageLimit, 4000), digest),
  )
}
