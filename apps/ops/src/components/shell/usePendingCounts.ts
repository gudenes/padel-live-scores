import { useEffect, useState } from 'react'
import { pollAdmin } from './admin-poll'

export function usePendingCounts() {
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    const stops = ['/player-suggestions', '/player-claims'].map((route) => {
      const update = (count: number) => setCounts((previous) => ({ ...previous, [route]: count }))
      return pollAdmin<{ count: number }>(
        '/api/internal' + route + '/count',
        60_000,
        (data) => update(typeof data.count === 'number' ? data.count : 0),
        () => update(0),
      )
    })
    return () => stops.forEach((stop) => stop())
  }, [])
  return counts
}
