import 'server-only'
import { checkedImage, parseIndex, remoteIndex, remoteImage } from './thumbnail-storage'
import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Entry } from './catalog'
import { videoStorageReady } from '@/lib/match-video-storage'
import { calibration, matches, publishedReel, type ReelSource, type SourceKey } from './reel-storage'

// Optional private stills. Never look up a frame by a mutable match ID alone.
function folder(entry: Pick<Entry, 'video' | 'revision'>) {
  return path.join(
    process.env.SHOT_FRAME_DIR ||
      path.join(/* turbopackIgnore: true */ process.cwd(), '.next/cache/shot-frames'),
    entry.video,
    String(entry.revision),
  )
}
async function localIndex(video: string, revision: number) {
  const file = path.join(folder({ video, revision }), 'v1', 'manifest.json')
  const data = await readFile(file).catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  return data && parseIndex(data, video, revision)
}

export async function thumbnailInfo(entry: Entry, firstKey: string) {
  const { video, revision } = entry
  if (process.env.NODE_ENV === 'production') {
    if (!videoStorageReady()) return null
    try {
      return (await remoteIndex(video, revision)).picks
    } catch (e) {
      // Only a missing package selects automatic generation. Reject a corrupt index.
      if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
        return 'automatic' as const
      throw e
    }
  }
  const index = await localIndex(video, revision)
  if (index) return index.picks
  // Older local setups can have a reel folder without any stills.
  await access(path.join(folder(entry), firstKey + '.jpg'))
  return featuredShots(entry)
}

export async function frame(video: string, revision: number, key: string) {
  if (process.env.NODE_ENV === 'production') {
    return { data: await remoteImage(video, revision, key), type: 'image/avif' }
  }
  const dir = folder({ video, revision })
  const index = await localIndex(video, revision)
  if (!index) return { data: await readFile(path.join(dir, key + '.jpg')), type: 'image/jpeg' }
  const digest = index.images[key]
  if (!digest) throw Error('Unknown thumbnail')
  const data = await readFile(path.join(dir, 'v1', digest + '.avif'))
  return { data: checkedImage(data, digest), type: 'image/avif' }
}

async function featuredShots(entry: Entry): Promise<{ number: number; title: string }[]> {
  try {
    const picks = JSON.parse(await readFile(path.join(folder(entry), 'highlights.json'), 'utf8'))
    return Array.isArray(picks)
      ? picks.filter((p) => Number.isSafeInteger(p?.number) && typeof p.title === 'string').slice(0, 12)
      : []
  } catch {
    return []
  }
}

export async function reelSource(entry: SourceKey): Promise<ReelSource | null> {
  if (process.env.NODE_ENV === 'production') return videoStorageReady() ? publishedReel(entry) : null
  try {
    const directory = path.join(folder(entry), 'reel')
    const meta = calibration.parse(JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8')))
    if (!matches(meta, entry)) return null
    return {
      bytes: meta.bytes,
      points: meta.points,
      async load(n) {
        const raw = JSON.parse(await readFile(path.join(directory, n + '.json'), 'utf8'))
        const mask = await readFile(path.join(directory, 'mask.png'))
        return { raw, mask }
      },
    }
  } catch {
    return null
  }
}
