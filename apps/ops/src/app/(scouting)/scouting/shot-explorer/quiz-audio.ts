import type { AudioSample } from 'mediabunny'
import type { Quiz } from './reel-quiz'
import { fps } from './reel-model'

// Split the PCM block that straddles the pause, then move all later audio
// by the exact number of inserted video frames. Do not play the hit early.
export function quizAudio(mb: typeof import('mediabunny'), quiz: Quiz, from: number) {
  const cut = (quiz.freeze - from) / fps
  const duration = quiz.hold / fps
  let inserted = false
  return (sample: AudioSample) => {
    const { timestamp, sampleRate, numberOfChannels, numberOfFrames } = sample
    if (inserted) {
      sample.setTimestamp(timestamp + duration)
      return sample
    }
    const split = Math.max(0, Math.round((cut - timestamp) * sampleRate))
    if (split >= numberOfFrames) return sample
    inserted = true
    const pcm = new Float32Array(numberOfFrames * numberOfChannels)
    sample.copyTo(pcm, { format: 'f32', planeIndex: 0 })
    const n = Math.round(duration * sampleRate) * numberOfChannels
    const audio = new Float32Array(pcm.length + n)
    const at = split * numberOfChannels
    audio.set(pcm.subarray(0, at))
    audio.set(pcm.subarray(at), at + n)
    return new mb.AudioSample({ timestamp, sampleRate, numberOfChannels, format: 'f32', data: audio })
  }
}
