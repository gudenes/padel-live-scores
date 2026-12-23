import { fps, showResult, type Assets, type Edit } from './reel-model'

async function decode(src: string) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}
export async function graphics(data: Assets) {
  const [before, after, mask] = await Promise.all([data.before, data.after, data.mask].map(decode))
  return { before, after, mask }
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
) {
  const scale = edit.wide ? 1080 / 1920 : 1660 / 1080,
    top = edit.wide ? 596 : 0
  const center = data.center[Math.max(0, Math.min(data.center.length - 1, frame - data.first))]
  const left = edit.wide ? 0 : Math.min(0, Math.max(1080 - 1920 * scale, 540 - center * scale))
  ctx.fillStyle = '#091315'
  ctx.fillRect(0, 0, 1080, 1920)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  draw(left, top, 1920 * scale, 1080 * scale)
  if (left + 575 * scale > 0) ctx.drawImage(images.mask, left, top, 575 * scale, 178 * scale)
  if (!edit.wide) {
    const fade = ctx.createLinearGradient(0, 1300, 0, 1660)
    fade.addColorStop(0, 'rgba(9,19,21,0)')
    fade.addColorStop(0.8, 'rgba(9,19,21,.96)')
    fade.addColorStop(1, '#091315')
    ctx.fillStyle = fade
    ctx.fillRect(0, 1300, 1080, 360)
  }
  if (edit.score)
    ctx.drawImage(
      showResult(data, frame) ? images.after : images.before,
      210,
      edit.wide ? 1272 : 1500,
      660,
      120,
    )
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
  const input = new mb.Input({
    formats: [mb.MP4],
    source: new mb.CustomSource({
      getSize: () => data.bytes,
      prefetchProfile: 'network',
      maxCacheSize: 32 * 1024 * 1024,
      read: (start, end) => readRange(video, start, end, data.bytes, signal),
    }),
  })
  const target = new mb.BufferTarget()
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const ctx = canvas.getContext('2d', { alpha: false })!
  let frames = 0
  let job: Awaited<ReturnType<typeof mb.Conversion.init>> | undefined
  const cancel = () => {
    void job?.cancel().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const conversion = (job = await mb.Conversion.init({
      input,
      output,
      trim: { start: edit.from / fps, end: edit.to / fps },
      video: {
        codec: 'avc',
        bitrate: 11500000,
        keyFrameInterval: 1,
        processedWidth: 1080,
        processedHeight: 1920,
        process(sample) {
          if (signal.aborted) return null
          paint(
            ctx,
            (...args) => sample.draw(ctx, ...args),
            edit.from + Math.round(sample.timestamp * fps),
            data,
            images,
            edit,
          )
          frames++
          return canvas
        },
      },
      audio: edit.audio ? { codec: 'aac' } : { discard: true },
    }))
    signal.throwIfAborted()
    if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.type === 'video'))
      throw Error('H.264 encoding is unavailable. Try desktop Chrome.')
    if (edit.audio && !conversion.utilizedTracks.some((t) => t.type === 'audio'))
      throw Error('Audio encoding is unavailable. Turn off match audio or use desktop Chrome.')
    conversion.onProgress = (p) => {
      if (!signal.aborted) progress(Math.min(99, Math.floor(p * 100)))
    }
    await conversion.execute()
    signal.throwIfAborted()
    if (!target.buffer?.byteLength || frames !== edit.to - edit.from)
      throw Error('The exported frame count does not match your trim. Please retry.')
    return new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    signal.removeEventListener('abort', cancel)
    input.dispose()
  }
}
