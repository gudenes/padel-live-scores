import type { PregameData } from '@/lib/scouting/intelligence/pregame'

type Value = { data: PregameData; expires: number }

// One store per open report. Never share client data across users or persist it in browser storage.
export function createPregameStore() {
  const saved = new Map<string, Value>()
  const pending = new Map<string, Promise<PregameData>>()
  const key = (matchId: string, year: string) => matchId + ':' + year
  const peek = (matchId: string, year: string) => {
    const entry = saved.get(key(matchId, year))
    return entry && entry.expires > Date.now() ? entry.data : undefined
  }
  function load(matchId: string, year: string) {
    const current = peek(matchId, year)
    if (current) return Promise.resolve(current)
    const id = key(matchId, year)
    const running = pending.get(id)
    if (running) return running
    const started = Date.now()
    const url =
      '/api/internal/scouting/' +
      encodeURIComponent(matchId) +
      '/pregame' +
      (year ? '?year=' + encodeURIComponent(year) : '')
    const request = fetch(url, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw Error(data.error || 'Could not load comparison.')
        if (!Array.isArray(data.players) || data.players.length !== 4 || !data.year)
          throw Error('Comparison unavailable.')
        const ttl = Math.min(300000, Number(response.headers.get('X-Pregame-Valid-Ms') ?? 60000))
        const value = { data, expires: started + ttl }
        saved.set(id, value)
        saved.set(key(matchId, data.year), value)
        return data as PregameData
      })
      .finally(() => pending.delete(id))
    pending.set(id, request)
    return request
  }
  return { peek, load }
}
