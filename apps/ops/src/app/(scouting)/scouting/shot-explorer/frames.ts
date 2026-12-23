import 'server-only'
import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Entry } from './catalog'

// Optional private stills. Never look up a frame by a mutable match ID alone.
function folder(entry: Pick<Entry, 'video' | 'revision'>) {
  return path.join(
    process.env.SHOT_FRAME_DIR || path.join(process.cwd(), '.next/cache/shot-frames'),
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

export type SourceKey = Pick<Entry, 'video' | 'revision' | 'id'>
export async function reelSource(entry: SourceKey) {
  try {
    const directory = path.join(folder(entry), 'reel')
    const meta = JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8'))
    if (
      meta.version !== 1 ||
      meta.matchId !== entry.id ||
      meta.reportRevision !== entry.revision ||
      meta.uploadId !== entry.video ||
      meta.fps !== 30 ||
      meta.sourceWidth !== 1920 ||
      meta.sourceHeight !== 1080 ||
      !Number.isSafeInteger(meta.bytes)
    )
      return null
    return { directory, bytes: Number(meta.bytes) }
  } catch {
    return null
  }
}
