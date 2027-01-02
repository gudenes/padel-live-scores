import type { AudioSample, Input, Output, VideoSample } from 'mediabunny'
import { quizAudio } from './quiz-audio'
import { fps, outroFrames, reelEnd, type Edit } from './reel-model'

// Decode can begin one packet before the cut. Trim in PCM frames so that the
// inserted silence starts on the same frame as the frozen picture.
export function clipAudio(sample: AudioSample, start: number, end: number) {
  const offset = (t: number) => Math.round((t - sample.timestamp) * sample.sampleRate)
  const first = Math.max(0, offset(start))
  const last = Math.min(sample.numberOfFrames, offset(end))
  if (last <= first) return null
  const clipped = sample.trim(first, last)
  clipped.setTimestamp(Math.max(0, clipped.timestamp - start))
  return clipped
}

// Stream each countdown frame to the encoder. Returning the entire pause from
// Conversion.process would allocate up to 150 full-resolution canvases at once.
export async function exportTimeline(
  mb: typeof import('mediabunny'), input: Input, output: Output, canvas: HTMLCanvasElement,
  edit: Edit, signal: AbortSignal, progress: (value: number) => void,
  draw: (sample: VideoSample, frame: number, remaining: number) => void,
  sampleByTime = false,
) {
  const videoTrack = await input.getPrimaryVideoTrack()
  const audioTrack = edit.audio ? await input.getPrimaryAudioTrack() : null
  signal.throwIfAborted()
  if (!videoTrack) throw Error('This recording has no video track.')
  if (edit.audio && (!audioTrack || typeof AudioEncoder === 'undefined'))
    throw Error('Audio unavailable. Turn off match audio or use desktop Chrome.')
  const source = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: 16_000_000, keyFrameInterval: 1 })
  output.addVideoTrack(source, { frameRate: fps })
  const audio = audioTrack ? new mb.AudioSampleSource({ codec: 'aac', bitrate: 160000 }) : null
  if (audio) output.addAudioTrack(audio)
  const start = edit.from / fps, end = edit.to / fps
  const quiz = edit.quiz
  const total = reelEnd(edit) - edit.from
  let written = 0
  async function writeVideo(track: NonNullable<typeof videoTrack>) {
    const sink = new mb.VideoSampleSink(track)
    let next = edit.from
    // Untracked sources may be 25 fps or variable-rate. Sample the source
    // clock at output frame times without moving the freeze or audio.
    function* times() {
      for (let frame = edit.from; frame < edit.to; frame++) yield frame / fps
    }
    const samples = sampleByTime ? sink.samplesAtTimestamps(times()) : sink.samples(start, end)
    for await (const sample of samples) {
      if (!sample) throw Error('A frame is missing at this trim. Try a later start.')
      try {
        const frame = sampleByTime ? next : Math.round(sample.timestamp * fps)
        if (frame < edit.from || frame >= edit.to) continue
        if (frame !== next++) throw Error('The recording does not match the saved camera timing.')
        // Repeat the last decoded picture without reading beyond the trim.
        const hold = frame === quiz?.freeze ? quiz.hold : 0
        const extra = frame === edit.to - 1 ? outroFrames(edit) : 0
        for (let offset = -hold; offset <= extra; offset++) {
          signal.throwIfAborted()
          draw(sample, frame + Math.max(0, offset), Math.max(0, -offset))
          await source.add(written / fps, 1 / fps)
          written++
          if (!signal.aborted) progress(Math.min(99, Math.floor(100 * written / total)))
        }
      } finally {
        sample.close()
      }
    }
    source.close()
    if (written !== total) throw Error('The exported frame count does not match your trim. Please retry.')
  }
  async function writeAudio() {
    if (!audioTrack || !audio) return
    const process = quiz ? quizAudio(mb, quiz, edit.from) : null
    const sink = new mb.AudioSampleSink(audioTrack)
    let sampleRate = 0, channels = 0
    for await (const sample of sink.samples(start, end)) {
      try {
        signal.throwIfAborted()
        const chunk = clipAudio(sample, start, end)
        if (!chunk) continue
        try {
          const adjusted = process ? process(chunk) : chunk
          try {
            await audio.add(adjusted)
            sampleRate = adjusted.sampleRate
            channels = adjusted.numberOfChannels
          } finally {
            if (adjusted !== chunk) adjusted.close()
          }
        } finally {
          chunk.close()
        }
      } finally {
        sample.close()
      }
    }
    if (!sampleRate) throw Error('No match audio in this trim. Turn off match audio to export.')
    if (edit.outro) {
      signal.throwIfAborted()
      const silence = new mb.AudioSample({
        timestamp: (total - outroFrames(edit)) / fps, sampleRate, numberOfChannels: channels, format: 'f32',
        data: new Float32Array(Math.round(sampleRate * edit.outro.duration) * channels),
      })
      try { await audio.add(silence) } finally { silence.close() }
    }
    audio.close()
  }
  try {
    await output.start()
    await Promise.all([writeVideo(videoTrack), writeAudio()])
    signal.throwIfAborted()
    await output.finalize()
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  }
}
