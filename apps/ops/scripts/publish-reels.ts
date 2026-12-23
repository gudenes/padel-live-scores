// Run from apps/ops with database and private video storage credentials.
// Default is a read-only preflight. Publish the immutable manifest last.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { pgPool } from '../src/lib/db'
import { videoStorage } from '../src/lib/match-video-storage'
import { replay, type ScoutDoc } from '../src/lib/scouting/model'
import { scoutingDocument } from '../../../extensions/scouting-video-overlay/match.mjs'
import { catalog, flatten } from '../src/app/(scouting)/scouting/shot-explorer/catalog'
import { bounds, verifiedCamera } from '../src/app/(scouting)/scouting/shot-explorer/reel-model'
import {
  calibration,
  hash,
  maxAssetBytes,
  prefix,
  publishedReel,
  readObject,
} from '../src/app/(scouting)/scouting/shot-explorer/reel-storage'

async function checkPng(data: Buffer, width: number, height: number) {
  const image = sharp(data, { limitInputPixels: width * height })
  const meta = await image.metadata()
  if (meta.format !== 'png' || meta.width !== width || meta.height !== height)
    throw Error('Incorrect scoreboard or mask dimensions')
  await image.raw().toBuffer()
}

async function main() {
  const [dir, mode = '--check', ...rest] = process.argv.slice(2)
  if (!dir || rest.length || !['--check', '--publish', '--verify'].includes(mode))
    throw Error('Usage: publish-reels.ts DIRECTORY [--check|--publish|--verify]')
  const read = (name: string) => readFile(path.join(dir, name))
  const meta = calibration.parse(JSON.parse((await read('manifest.json')).toString()))
  const key = { id: meta.matchId, video: meta.uploadId, revision: meta.reportRevision }
  const storage = videoStorage(),
    { client, Bucket } = storage
  const db = pgPool()
  try {
    const {
      rows: [row],
    } = await db.query(
      `select s.document,s.players,v.byte_size,v.duration_seconds,v.object_key
    from operator_video_scouting_sessions s join match_video_uploads v on v.match_id=s.match_id
    and v.id::text=s.document#>>'{setup,processedVideoId}'
    where s.match_id=$1 and s.revision=$2 and v.id=$3 and v.match_kind='canonical' and v.status='ready'`,
      [key.id, key.revision, key.video],
    )
    if (!row || Number(row.byte_size) !== meta.bytes) throw Error('Report revision or recording mismatch')
    const head = await client.send(new HeadObjectCommand({ Bucket, Key: row.object_key }))
    if (head.ContentLength !== meta.bytes) throw Error('Recording size mismatch')
    const timeline = replay(scoutingDocument(row.document) as ScoutDoc).tracking.timeline
    const points = catalog(timeline, row.document.rallies, Number(row.duration_seconds))
    if (timeline.length !== meta.points || points.length !== meta.points) throw Error('Incomplete report')
    const files = new Map<string, Buffer>()
    function add(data: Buffer) {
      if (data.length > maxAssetBytes) throw Error('Reel asset too large')
      const digest = hash(data)
      files.set(digest, data)
      return digest
    }
    const mask = await read('mask.png')
    await checkPng(mask, 575, 178)
    const manifest = { ...meta, mask: add(mask), cameras: [] as string[] }
    let shots = 0
    for (const [i, p] of timeline.entries()) {
      const n = i + 1
      const data = await read(n + '.json')
      const raw = JSON.parse(data.toString('utf8'))
      const point = points.find((pt) => pt.id === p.id)
      if (
        !point ||
        p.number !== n ||
        !verifiedCamera(raw, p) ||
        raw.finish + 45 > Number(row.duration_seconds) * 30 + 1
      )
        throw Error('Camera or score mismatch at point ' + n)
      for (const clip of flatten([point], row.players)) {
        bounds(raw, clip)
        shots++
      }
      for (const image of [raw.before, raw.after]) {
        if (typeof image !== 'string' || !image.startsWith('data:image/png;base64,'))
          throw Error('Expected PNG')
        await checkPng(Buffer.from(image.slice(22), 'base64'), 660, 120)
      }
      manifest.cameras.push(add(data))
    }
    console.log(
      'Validated',
      meta.points,
      'points,',
      shots,
      'shots,',
      meta.points * 2,
      'score graphics and mask',
    )
    if (mode === '--check') return
    const base = prefix(key)
    async function store(name: string, data: Buffer) {
      const Key = base + name
      if (mode === '--publish') {
        try {
          await client.send(
            new PutObjectCommand({
              Bucket,
              Key,
              Body: data,
              IfNoneMatch: '*',
              CacheControl: 'private, no-store',
              ContentType: name.endsWith('.json') ? 'application/json' : 'application/octet-stream',
            }),
          )
        } catch (e) {
          // A retry can reuse a byte-identical object. Never replace an active revision.
          if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 412) throw e
        }
      }
      const saved = await readObject(storage, Key, maxAssetBytes)
      if (!saved.equals(data)) throw Error('Stored asset differs from the verified copy: ' + name)
    }
    const assets = Array.from(files)
    for (let i = 0; i < assets.length; i += 6) {
      await Promise.all(assets.slice(i, i + 6).map(([name, data]) => store(name, data)))
      if (i % 60 === 54) console.log('Verified private objects', i + 6, 'of', assets.length)
    }
    await store('manifest.json', Buffer.from(JSON.stringify(manifest)))
    const remote = await publishedReel(key)
    if (!remote || remote.points !== timeline.length || remote.bytes !== meta.bytes)
      throw Error('Invalid published manifest')
    for (const i of [0, Math.floor(timeline.length / 2), timeline.length - 1]) {
      const part = await remote.load(i + 1)
      if (!part.mask.equals(mask) || !verifiedCamera(part.raw, timeline[i]))
        throw Error('Playback validation failed')
    }
    console.log('Private calibration verified through the reel reader.', meta.points, 'points available.')
  } finally {
    await db.end()
    client.destroy()
  }
}
main().catch((e) => {
  console.error(e.name, e.$metadata?.httpStatusCode ?? '', e.message)
  process.exitCode = 1
})
