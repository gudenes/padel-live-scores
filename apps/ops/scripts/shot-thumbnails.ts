// Run from apps/ops. Local generation never writes to the database or R2.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { pgPool } from '../src/lib/db'
import { videoStorage } from '../src/lib/match-video-storage'
import { videoUuid } from '../src/lib/scouting/match-video'
import { replay, type ScoutDoc } from '../src/lib/scouting/model'
import { scoutingDocument } from '../../../extensions/scouting-video-overlay/match.mjs'
import { catalog, flatten, labels } from '../src/app/(scouting)/scouting/shot-explorer/catalog'
import { hash, readObject } from '../src/app/(scouting)/scouting/shot-explorer/reel-storage'
import {
  checkedImage,
  imageLimit,
  indexLimit,
  parseIndex,
  picksSchema,
  thumbnailPrefix,
  type ThumbnailIndex,
} from '../src/app/(scouting)/scouting/shot-explorer/thumbnail-storage'

const exec = promisify(execFile)
const videos = process.env.SHOT_VIDEO_DIR || '.next/cache/scouting-video'
const root = process.env.SHOT_FRAME_DIR || '.next/cache/shot-frames'
async function pool<T>(items: T[], work: (item: T) => Promise<void>) {
  let i = 0
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < items.length) await work(items[i++])
    }),
  )
}

async function main() {
  const [video, mode = '--local', ...rest] = process.argv.slice(2)
  if (video === '--pending' && process.argv.length === 3) {
    // A worker can run this after ingestion, or periodically to pick up revisions.
    // Only consider recordings actually available on this machine.
    const ids = (await readdir(videos)).filter((id) => videoUuid.test(id))
    if (!ids.length) return
    const { rows } = await pgPool().query(
      `select v.id,s.revision from match_video_uploads v join operator_video_scouting_sessions s
       on v.match_id=s.match_id and s.document#>>'{setup,processedVideoId}'=v.id::text
       where v.id=any($1::uuid[]) and v.match_kind='canonical' and v.status='ready'
       and v.duration_seconds>0 and jsonb_array_length(s.document->'rallies')>0`,
      [ids],
    )
    for (const { id, revision } of rows) {
      try {
        const ready = await stat(path.join(root, id, String(revision), 'v1', 'manifest.json')).catch((e) => {
          if (e.code !== 'ENOENT') throw e
          return null
        })
        if (!ready) await processVideo(id, '--local')
        else console.log('Already generated', id, revision)
      } catch (error) {
        console.error(
          'Thumbnail generation failed for',
          id,
          error instanceof Error ? error.message : 'Unknown error',
        )
        process.exitCode = 1
      }
    }
    return
  }
  if (!videoUuid.test(video ?? '') || rest.length || !['--local', '--publish', '--verify'].includes(mode))
    throw Error('Usage: shot-thumbnails.ts UPLOAD_UUID [--local|--publish|--verify]')
  await processVideo(video, mode)
}

async function processVideo(video: string, mode: string) {
  const db = pgPool()
  const {
    rows: [row],
  } = await db.query(
    `select s.revision,s.document,s.players,v.duration_seconds,v.byte_size from operator_video_scouting_sessions s
     join match_video_uploads v on v.match_id=s.match_id and s.document#>>'{setup,processedVideoId}'=v.id::text
     where v.id=$1 and v.match_kind='canonical' and v.status='ready' and v.duration_seconds>0`,
    [video],
  )
  if (!row) throw Error('No matching ready recording and report')
  const revision = Number(row.revision)
  const points = catalog(
    replay(scoutingDocument(row.document) as ScoutDoc).tracking.timeline,
    row.document.rallies,
    Number(row.duration_seconds),
  )
  const jobs = points.flatMap((p) =>
    p.items.map((c) => ({
      key: p.number + '-' + c.index,
      time: Math.max(p.start, c.time - 0.1),
    })),
  )
  if (!jobs.length || new Set(jobs.map((j) => j.key)).size !== jobs.length)
    throw Error('Invalid shot catalog')
  const dir = path.join(root, video, String(revision))
  const folder = path.join(dir, 'v1')
  const manifest = path.join(folder, 'manifest.json')
  const input = path.join(videos, video)
  const file = (digest: string) => path.join(folder, digest + '.avif')
  if (mode === '--local') {
    const source = path.join(process.env.SHOT_STILLS_DIR || root, video, String(revision))
    const list = await readFile(path.join(source, 'highlights.json'), 'utf8').catch((e) => {
      if (e.code === 'ENOENT') return '[]'
      throw e
    })
    const picks = picksSchema.parse(JSON.parse(list))
    // Use the same longest winning rallies as Explorer when no editor has
    // selected highlight covers for this recording.
    if (!picks.length) {
      const winners = flatten(points, row.players)
        .filter((c) => c.outcome === 'winner')
        .sort((a, b) => b.point.items.length - a.point.items.length)
        .slice(0, 7)
      for (const c of winners)
        picks.push({
          number: c.point.number,
          title: c.name.split(' ').at(-1) + ' · ' + (labels[c.shot] ?? c.shot),
        })
    }
    for (const p of picks) {
      const point = points.find((x) => x.number === p.number)
      if (!point) throw Error('Unknown highlight point')
      jobs.push({ key: p.number + '-cover', time: Math.max(point.start, point.items.at(-1)!.time - 0.1) })
    }
    const index: ThumbnailIndex = { version: 1, video, revision, picks, images: {} }
    await mkdir(folder, { recursive: true })
    sharp.concurrency(1)
    let bytes = 0
    await pool(jobs, async ({ key, time }) => {
      const cover = key.endsWith('-cover')
      const data = await readFile(path.join(source, key + '.jpg')).catch(async (error) => {
        if (error.code !== 'ENOENT') throw error
        if ((await stat(input)).size !== Number(row.byte_size)) throw Error('Wrong recording size')
        const { stdout } = await exec(
          'ffmpeg',
          [
            '-nostdin',
            '-v',
            'error',
            '-threads',
            '2',
            '-ss',
            String(time),
            '-i',
            input,
            '-frames:v',
            '1',
            '-an',
            '-vf',
            cover ? 'scale=960:-2' : 'scale=320:-2',
            '-c:v',
            'png',
            '-threads',
            '1',
            '-f',
            'image2pipe',
            'pipe:1',
          ],
          { encoding: 'buffer', timeout: 30000, maxBuffer: 5000000 },
        )
        return stdout
      })
      const avif = await sharp(data)
        .resize(cover ? 960 : 320, cover ? 540 : 180, { withoutEnlargement: cover })
        .avif({ quality: cover ? 60 : 45, effort: 3 })
        .toBuffer()
      const digest = hash(avif)
      await writeFile(file(digest), checkedImage(avif, digest))
      index.images[key] = digest
      bytes += avif.length
    })
    // A rerun must produce the same manifest regardless of worker completion order.
    index.images = Object.fromEntries(jobs.map(({ key }) => [key, index.images[key]]))
    const body = Buffer.from(JSON.stringify(index))
    parseIndex(body, video, revision)
    const temp = manifest + '.' + process.pid + '.tmp'
    await writeFile(temp, body)
    await rename(temp, manifest)
    console.log('Local images', jobs.length, 'bytes', bytes, 'revision', revision)
    return
  }
  const body = await readFile(manifest)
  const index = parseIndex(body, video, revision)
  if (
    jobs.some((j) => !index.images[j.key]) ||
    Object.keys(index.images).length !== jobs.length + index.picks.length
  )
    throw Error('Incomplete shot catalog')
  const storage = videoStorage()
  const base = thumbnailPrefix(video, revision)
  async function check(name: string, data: Buffer, limit: number) {
    const Key = base + name
    if (mode === '--publish') {
      try {
        await storage.client.send(
          new PutObjectCommand({
            Bucket: storage.Bucket,
            Key,
            Body: data,
            ContentType: name.endsWith('.avif') ? 'image/avif' : 'application/json',
            IfNoneMatch: '*',
          }),
        )
      } catch (e) {
        if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 412) throw e
      }
    }
    if (!data.equals(await readObject(storage, Key, limit))) throw Error('Conflicting or incomplete ' + name)
  }
  await pool([...new Set(Object.values(index.images))], async (digest) => {
    await check(digest + '.avif', checkedImage(await readFile(file(digest)), digest), imageLimit)
  })
  await check('manifest.json', body, indexLimit)
  console.log('Verified', jobs.length, 'shots for revision', revision)
}
main()
  .catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
  .finally(() => pgPool().end())
