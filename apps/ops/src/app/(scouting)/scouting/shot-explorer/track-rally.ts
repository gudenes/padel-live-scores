import { candidates, height, planCamera, width, type Candidate } from './ball-path'
import { fps, type CameraPath } from './reel-model'
import { openRecording } from './reel-render'

// Cache coordinates only, scoped to this tab. The URL binds match, upload,
// report revision and rally identity. Never persist video frames or credentials.
const paths = new Map<string, CameraPath>()

export async function trackRally(
  video: string, key: string, bytes: number, first: number, last: number, finish: number,
  signal: AbortSignal, progress: (percent: number) => void,
) {
  const cached = paths.get(key)
  if (cached) return cached
  if (typeof VideoDecoder === 'undefined') throw Error('Video decoding unavailable')
  const mb = await import('mediabunny')
  signal.throwIfAborted()
  const input = openRecording(mb, video, bytes, signal)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || Math.abs(track.displayWidth / track.displayHeight - 16 / 9) > .05)
      throw Error('Unsupported broadcast')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false })
    if (!ctx) throw Error('Canvas unavailable')
    const count = last - first
    const frames: Candidate[][] = Array.from({ length: count }, () => [])
    const queue: Uint8ClampedArray[] = []
    function* times() {
      for (let frame = first; frame < last; frame++) yield frame / fps
    }
    const sink = new mb.VideoSampleSink(track)
    let i = 0, update = performance.now()
    for await (const sample of sink.samplesAtTimestamps(times())) {
      if (!sample) throw Error('Missing frame')
      try {
        signal.throwIfAborted()
        sample.draw(ctx, 0, 0, width, height)
        queue.push(ctx.getImageData(0, 0, width, height).data)
      } finally {
        sample.close()
      }
      if (queue.length === 5) {
        frames[i - 2] = candidates(queue[0], queue[2], queue[4])
        queue.shift()
      }
      i++
      if (performance.now() - update > 40) {
        progress(Math.floor(99 * i / count))
        await new Promise(resolve => setTimeout(resolve, 0))
        update = performance.now()
      }
    }
    signal.throwIfAborted()
    const result = i === count ? planCamera(frames, first, finish) : null
    if (result) {
      if (paths.size >= 24) paths.delete(paths.keys().next().value!)
      paths.set(key, result)
    }
    return result
  } finally {
    input.dispose()
  }
}
