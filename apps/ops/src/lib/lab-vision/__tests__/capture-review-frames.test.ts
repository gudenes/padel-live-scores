import {afterEach, describe, expect, it, vi} from 'vitest'
import {captureReviewFrames, reviewFrameSize, validateCaptureTimes} from '../capture-review-frames'
import {reviewFrameTimes} from '../ai-review-types'

describe('AI review source-frame capture', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('keeps near-contact evidence inside short clips, including repeated boundary frames', () => {
    const times = reviewFrameTimes({time: .2, start: 0, end: .4})
    expect(times).toEqual([0, 0, .2, .4, .4])
    expect(() => validateCaptureTimes(times)).not.toThrow()
  })

  it('rejects missing, unordered or nonfinite evidence timestamps', () => {
    for (const times of [[1], [1, 2, 1, 3, 4], [0, 1, NaN, 3, 4], [-1, 0, 1, 2, 3]]) {
      expect(() => validateCaptureTimes(times)).toThrow('five ordered')
    }
  })

  it('preserves portrait and landscape aspect ratios without enlarging small sources', () => {
    expect(reviewFrameSize(3840, 2160)).toEqual({width: 1280, height: 720})
    expect(reviewFrameSize(1080, 1920)).toEqual({width: 720, height: 1280})
    expect(reviewFrameSize(640, 480)).toEqual({width: 640, height: 480})
    expect(() => reviewFrameSize(0, 1080)).toThrow('dimensions')
    expect(() => reviewFrameSize(Infinity, 1080)).toThrow('dimensions')
  })

  function source() {
    class Video extends EventTarget {
      duration = 20
      readyState = 0
      videoWidth = 1920
      videoHeight = 1080
      seeking = false
      error = null
      src = ''
      position = 0
      get currentTime() {return this.position}
      set currentTime(time: number) {
        this.position = time; this.seeking = true
        queueMicrotask(() => {this.seeking = false; this.dispatchEvent(new Event('seeked'))})
      }
      load = vi.fn(() => {
        if (this.src) queueMicrotask(() => {this.readyState = 2; this.dispatchEvent(new Event('loadeddata'))})
      })
      pause = vi.fn()
      removeAttribute = vi.fn(() => {this.src = ''})
    }
    const video = new Video()
    const captured: number[] = []
    const context = {drawImage: vi.fn(() => captured.push(video.currentTime))}
    const canvas = {width: 0, height: 0, getContext: () => context, toDataURL: vi.fn(() => 'data:image/jpeg;base64,YQ==')}
    vi.stubGlobal('window', {location: {href: 'https://admin.example/lab-vision'}})
    vi.stubGlobal('document', {createElement: (tag: string) => tag === 'video' ? video : canvas})
    return {video, canvas, captured}
  }

  it('decodes the requested times from an isolated video and releases its source', async () => {
    const {video, canvas, captured} = source()
    const times = [1, 1.35, 1.7, 2.05, 2.4]
    const frames = await captureReviewFrames('/api/source', times)
    expect(captured).toEqual(times)
    expect(frames.map(frame => frame.time)).toEqual(times)
    expect(canvas.toDataURL).toHaveBeenCalledTimes(5)
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
    expect(video.pause).toHaveBeenCalledOnce()
    expect(canvas.width).toBe(0)
  })

  it('stops capturing on cancellation and still releases the decoder', async () => {
    const {video, captured} = source()
    const controller = new AbortController()
    await expect(captureReviewFrames('/api/source', [1, 2, 3, 4, 5], {
      signal: controller.signal,
      onProgress: done => {if (done === 2) controller.abort()},
    })).rejects.toMatchObject({name: 'AbortError'})
    expect(captured).toEqual([1, 2])
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
  })

  it('reports blocked canvas access and never returns incomplete evidence', async () => {
    const {video, canvas} = source()
    canvas.toDataURL.mockImplementation(() => {throw new DOMException('Tainted canvas', 'SecurityError')})
    await expect(captureReviewFrames('/api/source', [1, 2, 3, 4, 5])).rejects.toThrow('does not allow frame capture')
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
  })
})
