// One outstanding request per badge. Hidden tabs should not compete with
// foreground work. A denied tab needs fresh navigation before polling again.
export function pollAdmin<T>(
  path: string,
  interval: number,
  onData: (data: T) => void,
  onDenied: () => void,
  onError?: () => void,
  refreshEvent?: string,
) {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: AbortController | undefined
  let failures = 0

  function stop() {
    stopped = true
    clearTimeout(timer)
    active?.abort()
    document.removeEventListener('visibilitychange', poll)
    if (refreshEvent) window.removeEventListener(refreshEvent, poll)
  }

  async function poll() {
    if (stopped || active || document.hidden) return
    clearTimeout(timer)
    active = new AbortController()
    try {
      const response = await fetch(path, { cache: 'no-store', signal: active.signal })
      if (stopped) return
      if (response.status === 401 || response.status === 403) {
        stop()
        onDenied()
        return
      }
      if (!response.ok) throw new Error('Status unavailable')
      const data: T = await response.json()
      if (!stopped) onData(data)
      failures = 0
    } catch {
      failures = Math.min(failures + 1, 4)
      if (!stopped) onError?.()
    } finally {
      active = undefined
      if (!stopped) timer = setTimeout(poll, Math.min(interval * 2 ** failures, 120_000))
    }
  }

  document.addEventListener('visibilitychange', poll)
  if (refreshEvent) window.addEventListener(refreshEvent, poll)
  void poll()
  return stop
}
