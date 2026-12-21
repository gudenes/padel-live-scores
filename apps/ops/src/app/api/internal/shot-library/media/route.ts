import { libraryContact } from '@/lib/vision-taxonomy'
import { drainShots } from '@/lib/shot-library-extraction'
import { randomUUID } from 'node:crypto'
import {
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3'
import { auth } from '@/lib/auth'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
import { check } from '@/lib/rate-limit'
import { pgPool } from '@/lib/db'
import { videoStorage } from '@/lib/match-video-storage'
import { key, clip } from '@/lib/shot-library'
import { createShot, attachVideo, loadShot } from '@/lib/shot-library-sql'
import { jobJson as json } from '@/lib/lab-vision-jobs'

export const runtime = 'nodejs'
const assets = {
  video: ['video.mp4', 'video/mp4'],
  overlay: ['overlay.mp4', 'video/mp4'],
  track: ['track.json', 'application/json'],
  poster: ['poster.webp', 'image/webp'],
} as const
const prefix = 'vision/shot-library/'
export async function GET(req: Request) {
  const user = (await auth())?.user
  if (!user?.id || !user.isOperator)
    return json({ error: 'Administrator access required.' }, 403)
  const params = new URL(req.url).searchParams,
    id = params.get('id'),
    kind = params.get('kind')
  if (!key.safeParse(id).success || !kind || !Object.hasOwn(assets, kind))
    return json({ error: 'Invalid asset.' }, 400)
  const range = req.headers.get('range')
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return new Response(null, { status: 416 })
  const [file, type] = assets[kind as keyof typeof assets]
  try {
    const row = (
      await pgPool().query(
        'select media,bundle,analysis_assets from public.vision_shot_library where id=$1',
        [id],
      )
    ).rows[0]
    if (!row?.media || (!row.bundle && kind !== 'video'))
      return json({ error: 'No media attached.' }, 404)
    const { client, Bucket } = videoStorage()
    const asset = await client.send(
      new GetObjectCommand({
        Bucket,
        Key:
          prefix +
          row.media +
          '/' +
          (kind !== 'video' && row.analysis_assets
            ? row.analysis_assets + '/'
            : '') +
          file,
        Range: range ?? undefined,
      }),
      { abortSignal: req.signal },
    )
    if (!asset.Body) return json({ error: 'Missing asset.' }, 404)
    const headers = new Headers({
      'Content-Type': type,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Accept-Ranges': 'bytes',
    })
    if (asset.ContentLength != null)
      headers.set('Content-Length', String(asset.ContentLength))
    if (asset.ContentRange) headers.set('Content-Range', asset.ContentRange)
    if (kind === 'track' || params.get('download') === '1')
      headers.set(
        'Content-Disposition',
        'attachment; filename="' + id + '-' + file + '"',
      )
    return new Response(asset.Body.transformToWebStream(), {
      status: asset.ContentRange ? 206 : 200,
      headers,
    })
  } catch (err) {
    const status = (err as { $metadata?: { httpStatusCode?: number } })
      ?.$metadata?.httpStatusCode
    return json(
      { error: 'Cannot read media.' },
      status === 416 || status === 404 ? status : 503,
    )
  }
}

// Inspect the MP4 container without decoding untrusted video on the server.
function box(data: Buffer, name: string) {
  for (let pos = 0; pos + 8 <= data.length;) {
    const n = data.readUInt32BE(pos)
    if (n < 8 || pos + n > data.length) return
    if (data.toString('ascii', pos + 4, pos + 8) === name)
      return data.subarray(pos + 8, pos + n)
    pos += n
  }
}
function duration(data: Buffer) {
  const moov = box(data, 'moov'),
    header = moov && box(moov, 'mvhd')
  if (
    data.toString('ascii', 4, 8) !== 'ftyp' ||
    !box(data, 'mdat') ||
    !header ||
    header.length < 32
  )
    return NaN
  return header[0] === 1
    ? Number(header.readBigUInt64BE(24)) / header.readUInt32BE(20)
    : header.readUInt32BE(16) / header.readUInt32BE(12)
}
const max = 20 * 1024 * 1024
async function readFile(req: Request) {
  const reader = req.body?.getReader()
  if (!reader || Number(req.headers.get('content-length')) > max) return
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
export async function POST(req: Request) {
  const user = (await auth())?.user
  if (!user?.id || !user.isOperator || !hasAdminRequestOrigin(req))
    return json(
      { error: 'Administrator access and same origin required.' },
      403,
    )
  if (!check('vision-upload:' + user.id, 30, 60000).allowed)
    return json({ error: 'Please wait before retrying.' }, 429)
  const params = new URL(req.url).searchParams,
    id = params.get('id'),
    revision = Number(params.get('revision'))
  if (
    !key.safeParse(id).success ||
    req.headers.get('content-type') !== 'video/mp4'
  )
    return json({ error: 'Use an MP4 and a valid clip ID.' }, 400)
  try {
    const body = await readFile(req)
    if (!body) return json({ error: 'Video must be under 20 MB.' }, 413)
    const length = duration(body)
    if (!Number.isFinite(length) || length < 0.25 || length > 30)
      return json(
        { error: 'Provide a standard MP4 between 0.25 and 30 seconds.' },
        400,
      )
    const existing = (await pgPool().query(loadShot, [id])).rows[0]
    if (
      (existing && (existing.playable || existing.revision !== revision)) ||
      (!existing && revision)
    )
      return json(
        {
          error: 'Clip already exists or was changed. Use a new ID or refresh.',
        },
        409,
      )
    if (
      existing &&
      Math.abs(existing.evidence.end - existing.evidence.start - length) > 0.08
    )
      return json({ error: 'Video length does not match the reference.' }, 400)
    const evidence = clip.safeParse({
      id,
      shot: params.get('shot'),
      source: 'upload',
      side: params.get('side'),
      hand: params.get('hand'),
      view: params.get('view'),
      scope: 'Full body',
      cue: 'Automatic analysis pending. Verify timing before grading.',
      proposal: 'Unrated',
      evidenceType: 'Manual upload',
      start: 0,
      end: length,
      times: [0.05, 0.25, 0.5, 0.75, 0.95].map((k) =>
        Number((k * length).toFixed(4)),
      ),
      poses: Array(5).fill(Array(17).fill(null)),
      values: Array(5).fill([null, null, null, null]),
    })
    if (!existing && !evidence.success)
      return json({ error: 'Provide shot, hand, side and camera angle.' }, 400)
    const media = randomUUID(),
      { client, Bucket } = videoStorage(),
      Key = prefix + media + '/video.mp4'
    await client.send(
      new PutObjectCommand({
        Bucket,
        Key,
        Body: body,
        ContentType: 'video/mp4',
        CacheControl: 'private, no-store',
        IfNoneMatch: '*',
      }),
    )
    const item = existing
      ? await pgPool().query(attachVideo, [id, revision, media, user.id])
      : await pgPool().query(createShot, [
          id,
          JSON.stringify(evidence.data),
          user.id,
          media,
        ])
    if (!item.rows[0]) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }))
      return json(
        { error: 'Another reviewer changed this clip. Refresh to see it.' },
        409,
      )
    }
    if (process.env.VISION_SHOT_KEY) void drainShots()
    return json(
      {
        ...item.rows[0],
        classification: libraryContact(item.rows[0].evidence),
      },
      201,
    )
  } catch {
    return json(
      {
        error: 'Unable to store this video. Check the library before retrying.',
      },
      503,
    )
  }
}
