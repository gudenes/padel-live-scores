import { useEffect, useState } from 'react'
import { fps, needsVideoScan, type Assets, type CameraPath, type Edit } from './reel-model'

type State = { key: string; camera?: CameraPath; percent?: number; failure?: string }

export function useBallPath(video: string, url: string, data: Assets, trim: Edit) {
  const [state, setState] = useState<State>()
  const [attempt, retry] = useState(0)
  const { bytes, serve, finish } = data
  // Analyse the live portion of the trim plus context on either side. Title,
  // quiz, outro or language changes do not require another decode.
  const first = Math.max(serve, Math.min(finish - fps, trim.from - fps))
  const last = Math.min(finish, Math.max(first + fps, trim.to + fps))
  const key = needsVideoScan(data, trim.framing)
    ? [url, bytes, first, last, attempt].join(':') : ''
  const current = state?.key === key ? state : undefined
  useEffect(() => {
    if (!key || current?.camera || current?.failure) return
    const ctrl = new AbortController()
    const { signal } = ctrl
    async function run() {
      try {
        const { trackRally } = await import('./track-rally')
        signal.throwIfAborted()
        const camera = await trackRally(video, key, bytes, first, last, finish, signal, percent => {
          if (!signal.aborted) setState({ key, percent })
        })
        if (!signal.aborted) setState(camera ? { key, camera } : {
          key, failure: 'The ball is hard to follow here. Shorten the clip or choose Full court.',
        })
      } catch {
        if (!signal.aborted) setState({
          key, failure: 'Tracking could not load. Retry or choose Full court.',
        })
      }
    }
    const timer = setTimeout(run, 180)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [key, bytes, first, last, finish, video, current?.camera, current?.failure])
  const unavailable = data.fullCourtOnly && data.trackingUnavailable && trim.framing !== 'full'
  return {
    camera: current?.camera,
    blocked: !!unavailable || (!!key && !current?.camera),
    failure: unavailable ? 'Saved tracking could not be verified. Reopen this Reel to retry or choose Full court.' : current?.failure,
    percent: current?.percent ?? 0,
    retry: () => retry(n => n + 1),
  }
}
