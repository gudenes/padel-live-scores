import { ink, paintArtwork, reelCamera } from './reel-artwork'
import { exportTimeline } from './quiz-export'
import { cameraCenter, showResult, type Assets, type Edit } from './reel-model'

async function decode(src: string) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}
export async function graphics(data: Assets) {
  const [before, after, mask, logo, wordmark] = await Promise.all([
    data.fullCourtOnly ? null : decode(data.before), data.fullCourtOnly ? null : decode(data.after),
    data.fullCourtOnly ? null : decode(data.mask), decode('/brand/padelnachos-horizontal.png'), decode('/brand/padelnachos-wordmark.png'),
    document.fonts.load('800 64px NachosInter'),
  ])
  return { before, after, mask, logo, wordmark }
}
export type Graphics = Awaited<ReturnType<typeof graphics>>
type DrawVideo = (x: number, y: number, width: number, height: number) => void

// Both preview and encoding draw onto the same 1080 x 1920 coordinate system.
export function paint(
  ctx: CanvasRenderingContext2D,
  draw: DrawVideo,
  frame: number,
  data: Assets,
  images: Graphics,
  edit: Edit,
  remaining = 0,
) {
  const age = frame - edit.to
  frame = Math.min(edit.to - 1, frame)
  const score = edit.header === 'scoreboard' ? (showResult(data, frame) ? images.after : images.before) : null
  const camera = data.fullCourtOnly ? data.labVision ?? edit.camera : data
  const shot = reelCamera(camera ? cameraCenter(camera, frame, edit.to) : 960,
    camera ? edit.framing : 'full', !!(edit.quiz || edit.sequence))
  ctx.fillStyle = ink
  ctx.fillRect(0, 0, 1080, 1920)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  draw(shot.left, shot.top, shot.width, shot.height)
  if (images.mask && shot.left + 575 * shot.scale > 0)
    ctx.drawImage(images.mask, shot.left, shot.top, 575 * shot.scale, 178 * shot.scale)
  paintArtwork(ctx, edit, frame, remaining, images, age)
  if (score) ctx.drawImage(score, 144, 50, 792, 144)
}

// The authenticated relay serves at most 8 MiB per range. Reject redirects or
// short reads instead of treating a login page or truncated source as an MP4.
export async function readRange(url: string, start: number, end: number, total: number, signal: AbortSignal) {
  const bytes = new Uint8Array(end - start)
  for (let offset = start; offset < end;) {
    const next = Math.min(end, offset + 8 * 1024 * 1024)
    const r = await fetch(url, {
      headers: { Range: 'bytes=' + offset + '-' + (next - 1) },
      signal,
      redirect: 'error',
      cache: 'no-store',
    })
    if (
      r.status !== 206 ||
      r.headers.get('content-range') !== 'bytes ' + offset + '-' + (next - 1) + '/' + total
    )
      throw Error('The recording has changed or is unavailable. Reopen the shot.')
    const chunk = new Uint8Array(await r.arrayBuffer())
    if (chunk.length !== next - offset) throw Error('The video download stopped early. Retry the export.')
    bytes.set(chunk, offset - start)
    offset = next
  }
  return bytes
}

export function openRecording(
  mb: typeof import('mediabunny'), video: string, bytes: number, signal: AbortSignal,
) {
  return new mb.Input({
    formats: [mb.MP4],
    source: new mb.CustomSource({
      getSize: () => bytes,
      prefetchProfile: 'network',
      maxCacheSize: 32 * 1024 * 1024,
      read: (start, end) => readRange(video, start, end, bytes, signal),
    }),
  })
}

export async function encode(
  video: string,
  data: Assets,
  images: Graphics,
  edit: Edit,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined')
    throw Error('This browser cannot encode video. Try desktop Chrome.')
  const mb = await import('mediabunny')
  signal.throwIfAborted()
  if (data.fullCourtOnly && edit.framing !== 'full' && (data.trackingUnavailable || (!data.labVision && !edit.camera))) throw Error('Wait for ball tracking before exporting.')
  const input = openRecording(mb, video, data.bytes, signal)
  const target = new mb.BufferTarget()
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const ctx = canvas.getContext('2d', { alpha: false })!
  try {
    await exportTimeline(mb, input, output, canvas, edit, signal, progress, (sample, frame, remaining) =>
      paint(ctx, (...args) => sample.draw(ctx, ...args), frame, data, images, edit, remaining), data.fullCourtOnly)
    signal.throwIfAborted()
    if (!target.buffer?.byteLength) throw Error('Reel export failed. Please retry.')
    return new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    input.dispose()
  }
}
