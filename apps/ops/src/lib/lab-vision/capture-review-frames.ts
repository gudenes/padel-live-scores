import {AI_REVIEW_LIMITS, type ReviewFrame} from './ai-review-types'

const abortError = () => new DOMException('Frame capture cancelled.', 'AbortError')

export function reviewFrameSize(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw Error('The source video has no decoded image dimensions.')
  }
  const scale = Math.min(1, AI_REVIEW_LIMITS.maxDimension / Math.max(width, height))
  return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))}
}

export function validateCaptureTimes(times: number[]) {
  if (times.length !== AI_REVIEW_LIMITS.frameCount || times.some((time, index) => !Number.isFinite(time) || time < 0 || (index > 0 && time < times[index - 1]))) {
    throw Error('The review needs five ordered source-video timestamps. Refresh the queue.')
  }
}

function waitForVideo(video: HTMLVideoElement, event: string, ready: () => boolean, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    const cleanup = () => {
      clearTimeout(timer)
      video.removeEventListener(event, check)
      video.removeEventListener('error', fail)
      signal?.removeEventListener('abort', abort)
    }
    const check = () => {if (ready()) {cleanup(); resolve()}}
    const fail = () => {cleanup(); reject(Error('The source video could not be decoded. Refresh its access and try again.'))}
    const abort = () => {cleanup(); reject(abortError())}
    video.addEventListener(event, check)
    video.addEventListener('error', fail)
    signal?.addEventListener('abort', abort, {once: true})
    timer = setTimeout(() => {cleanup(); reject(Error('Timed out loading a source frame. Check video playback and retry.'))}, 15000)
    if (signal?.aborted) abort()
    else if (video.error) fail()
    else check()
  })
}

function jpeg(canvas: HTMLCanvasElement) {
  for (const quality of [.84, .72, .6, .48, .36]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    const payload = dataUrl.slice(dataUrl.indexOf(',') + 1)
    const bytes = Math.floor(payload.length * 3 / 4) - (payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0)
    if (dataUrl.startsWith('data:image/jpeg;base64,') && bytes <= AI_REVIEW_LIMITS.maxFrameBytes) return dataUrl
  }
  throw Error('This source frame exceeds the review image limit. Use a smaller source rendition.')
}

/** Use a separate decoder so collecting evidence never moves the reviewer’s playback. */
export async function captureReviewFrames(
  src: string,
  times: number[],
  options: {signal?: AbortSignal; onProgress?: (captured: number, total: number) => void} = {},
): Promise<ReviewFrame[]> {
  validateCaptureTimes(times)
  const url = new URL(src, window.location.href)
  if (!['https:', 'http:'].includes(url.protocol)) throw Error('The source video URL is unavailable.')
  if (options.signal?.aborted) throw abortError()
  const video = document.createElement('video')
  const canvas = document.createElement('canvas')
  video.crossOrigin = 'anonymous'
  video.preload = 'auto'
  video.muted = true
  video.playsInline = true
  try {
    video.src = url.href
    video.load()
    await waitForVideo(video, 'loadeddata', () => video.readyState >= 2, options.signal)
    if (!Number.isFinite(video.duration) || times.some(time => time > video.duration + .001)) {
      throw Error('The source video duration does not match the saved review. Refresh the queue.')
    }
    const size = reviewFrameSize(video.videoWidth, video.videoHeight)
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) throw Error('This browser cannot capture review frames.')
    const frames: ReviewFrame[] = []
    for (const time of times) {
      if (options.signal?.aborted) throw abortError()
      // The exact end timestamp has no following decoded frame; stay within the final frame.
      const target = Math.min(time, Math.max(0, video.duration - .001))
      if (Math.abs(video.currentTime - target) > .001 || video.seeking) {
        video.currentTime = target
        await waitForVideo(video, 'seeked', () => !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - target) < .05, options.signal)
      }
      context.drawImage(video, 0, 0, size.width, size.height)
      frames.push({time: video.currentTime, dataUrl: jpeg(canvas)})
      options.onProgress?.(frames.length, times.length)
    }
    return frames
  } catch (error) {
    if (error instanceof DOMException && error.name === 'SecurityError') {
      throw Error('The video can play, but its source does not allow frame capture. Refresh access to use the admin video relay, then retry.')
    }
    throw error
  } finally {
    video.pause()
    video.removeAttribute('src')
    video.load()
    canvas.width = 0
    canvas.height = 0
  }
}
