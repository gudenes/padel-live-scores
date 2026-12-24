'use client'
import { movementGroups, type MovementPoint } from './movement-breakdown'
import { overviewScope } from './movement-report'
import { useEffect, useState, useMemo } from 'react'
import type { AnalysisResult } from './use-analysis-result'
import type { MovementOverview, MovementPlayerReport } from './movement-report'
import { useMovementSeries } from './use-movement-series'

type Report = MovementOverview | MovementPlayerReport
const recent = new Map<string, Promise<Report | null>>()

// One overview and up to four selected players per match. Deduplicate concurrent mounts.
export function readMovementReport(url: string, overview: boolean) {
  const found = recent.get(url)
  if (found) return found
  const request = fetch(url, { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw Error('Movement report unavailable')
      const value = await response.json()
      if (
        overview
          ? !Array.isArray(value?.all?.rows) || !Array.isArray(value.sets)
          : !value?.all?.efforts || !Array.isArray(value.intervals)
      )
        throw Error('Invalid movement report')
      return value as Report
    })
    .catch(() => {
      recent.delete(url)
      return null
    })
  if (recent.size >= 10) recent.delete(recent.keys().next().value!)
  recent.set(url, request)
  return request
}

export function usePublishedMovement(result: AnalysisResult, playerKey?: string) {
  const index = result.manifest.players.findIndex((p) => p.key === playerKey)
  const part = playerKey === undefined ? 'overview' : 'player-' + index
  const url =
    result.movementReport && (playerKey === undefined || index >= 0)
      ? result.movementReport.url + '&movement=' + part
      : ''
  const [state, setState] = useState<{ url: string; value: Report | null }>()
  useEffect(() => {
    if (!url) return
    let active = true
    readMovementReport(url, part === 'overview').then((value) => {
      if (active) setState({ url, value })
    })
    return () => {
      active = false
    }
  }, [url, part])
  const value = url && state?.url === url ? state.value : undefined
  // Never race the small published file with a download of the entire tracking archive.
  const raw = useMovementSeries(result, !url || value === null)
  return {
    ...raw,
    ready: !!value || !!raw.data,
    overview: value && 'sets' in value ? value : undefined,
    detail: value && 'intervals' in value ? value : undefined,
  }
}

export function useMovementOverview(
  result: AnalysisResult,
  players: { id: string; name: string }[],
  points: MovementPoint[],
  scope: string,
) {
  const { overview, data, motion, progress, error, ready } = usePublishedMovement(result)
  const m = result.manifest
  const groups = useMemo(
    () => movementGroups(points, 'set', m.start, m.end, m.broadcastOffset, m.scoutingAlignment),
    [points, m],
  )
  const group = groups.groups.find((g) => g.id === 's' + scope)
  const view = useMemo(() => {
    const saved = scope === 'all' ? overview?.all : overview?.sets.find((s) => s.id === group?.id)
    if (saved) return saved
    const selection = scope === 'all' ? undefined : (group ?? { id: '', label: '', windows: [], points: 0 })
    return overviewScope(m, players, { data: data ?? {}, motion: motion ?? {} }, selection, points)
  }, [overview, scope, group, m, players, data, motion, points])
  return { view, groups, progress, error, ready }
}
