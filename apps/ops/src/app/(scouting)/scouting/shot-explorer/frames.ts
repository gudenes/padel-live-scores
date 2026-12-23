import 'server-only'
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
export async function hasFrames(entry: Entry) {
  try {
    await access(folder(entry))
    return true
  } catch {
    return false
  }
}
export async function frame(video: string, revision: number, key: string) {
  return readFile(path.join(folder({ video, revision }), key + '.jpg'))
}

export async function featuredShots(entry: Entry): Promise<{ number: number; title: string }[]> {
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
