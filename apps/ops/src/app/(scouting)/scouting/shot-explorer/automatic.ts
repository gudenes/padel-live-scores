import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import sharp from 'sharp'
import { pgPool } from '@/lib/db'
import { videoStorage } from '@/lib/match-video-storage'
import { replay, type ScoutDoc } from '@/lib/scouting/model'
import { scoutingDocument } from '../../../../../../../extensions/scouting-video-overlay/match.mjs'
import { catalog, type Point, type Rally } from './catalog'
import { readObject } from './reel-storage'
import { bounded, imageLimit } from './thumbnail-storage'

const exec = promisify(execFile)
const clocks = bounded<{
  objectKey: string
  format: string
  times: Map<string, number>
  cover: string | null
}>(12)
const frames = bounded<Buffer>(128)

export function frameTimes(points: Point[]) {
  const times = new Map<string, number>()
  for (const p of points) {
    for (const c of p.items) times.set(p.number + '-' + c.index, Math.max(p.start, c.time - 0.1))
    const last = p.items.at(-1)
    if (last) times.set(p.number + '-cover', Math.max(p.start, last.time - 0.1))
  }
  return times
}

// Only the report can supply the video object and seek position. Never
// accept URLs, storage paths or arbitrary timestamps from a frame request.
export function recordingClock(video: string, revision: number) {
  return clocks(video + '/' + revision, async () => {
    const {
      rows: [row],
    } = await pgPool().query(
      `select s.document,v.duration_seconds,v.object_key,v.file_name from operator_video_scouting_sessions s
       join match_video_uploads v on v.match_id=s.match_id and s.document#>>'{setup,processedVideoId}'=v.id::text
       where v.id=$1 and s.revision=$2 and v.match_kind='canonical' and v.status='ready' and v.duration_seconds>0`,
      [video, revision],
    )
    if (!row) throw Error('Recording unavailable')
    const timeline = replay(scoutingDocument(row.document) as ScoutDoc).tracking.timeline
    const points = catalog(timeline, row.document.rallies as Rally[], Number(row.duration_seconds))
    const winners = points.filter((p) => p.items.at(-1)?.outcome === 'winner')
    const best = (winners.length ? winners : points)
      .slice()
      .sort((a, b) => b.items.length - a.items.length)[0]
    return {
      cover: best ? best.number + '-cover' : null,
      objectKey: String(row.object_key),
      format: /\.webm$/i.test(row.file_name) ? 'matroska' : 'mov',
      times: frameTimes(points),
    }
  })
}

// Keep CPU and memory bounded when many shelves enter view simultaneously.
const waiting: Array<() => void> = []
let running = 0
async function decode<T>(run: () => Promise<T>) {
  if (running < 2) running++
  else {
    if (waiting.length >= 48) throw Error('Thumbnail queue busy')
    await new Promise<void>((resolve) => waiting.push(resolve))
  }
  try {
    return await run()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

export const automaticKey = (video: string, revision: number, key: string) =>
  'shot-frames/auto-v1/' + video + '/' + revision + '/' + key + '.avif'
export function automaticFrame(video: string, revision: number, key: string) {
  const Key = automaticKey(video, revision, key)
  return frames(Key, async () => {
    const clock = await recordingClock(video, revision)
    const time = clock.times.get(key)
    if (time === undefined || !Number.isFinite(time)) throw Error('Unknown shot')
    const storage = videoStorage()
    const { client, Bucket } = storage
    try {
      return await readObject(storage, Key, imageLimit, 4500)
    } catch (e) {
      if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 404) throw e
    }
    const data = await decode(async () => {
      const url = await getSignedUrl(client, new GetObjectCommand({ Bucket, Key: clock.objectKey }), {
        expiresIn: 90,
      })
      const cover = key.endsWith('-cover')
      const { stdout } = await exec(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-threads',
          '1',
          '-protocol_whitelist',
          'https,tls,tcp',
          '-ss',
          String(time),
          '-f',
          clock.format,
          '-i',
          url,
          '-frames:v',
          '1',
          '-an',
          '-vf',
          cover ? 'scale=960:540' : 'scale=320:180',
          '-c:v',
          'png',
          '-threads',
          '1',
          '-f',
          'image2pipe',
          'pipe:1',
        ],
        {
          encoding: 'buffer',
          timeout: 20000,
          killSignal: 'SIGKILL',
          maxBuffer: 3000000,
          env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
        },
      ).catch(() => {
        throw Error('Could not decode thumbnail')
      }) // Never log a signed URL.
      const bytes = await sharp(stdout)
        .avif({ quality: cover ? 60 : 45, effort: 3 })
        .toBuffer()
      if (!bytes.length || bytes.length > imageLimit) throw Error('Invalid thumbnail size')
      return bytes
    })
    // Another replica may already have populated this immutable cache entry.
    await client
      .send(new PutObjectCommand({ Bucket, Key, Body: data, ContentType: 'image/avif', IfNoneMatch: '*' }), {
        abortSignal: AbortSignal.timeout(6000),
      })
      .catch((e) => {
        if (e.$metadata?.httpStatusCode !== 412)
          console.warn('Shot thumbnail cache write failed', video, revision, key)
      })
    return data
  })
}
