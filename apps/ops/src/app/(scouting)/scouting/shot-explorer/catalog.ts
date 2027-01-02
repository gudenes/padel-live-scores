import { pressureScore } from './pressure-story'
import { stakesFor } from './quiz-outcomes'
import { shots } from '@/lib/scouting/shots'
import { contactLog, type ContactRally } from '@/lib/scouting/contact-log'
import type { TimelinePoint } from '@/lib/scouting/tracking'

export type Entry = {
  id: string
  video: string
  revision: number
  tournamentId: string
  tournament: string
  location?: string
  round?: string
  detail: string
  label: string
  players: { id: string; name: string }[]
}
export type Rally = ContactRally & {
  point?: { smashType?: string }
  undone?: boolean
  start?: { time: number }
  end?: { time: number }
}
export const labels: Record<string, string> = {
  ...shots,
  serve: 'Serve',
  return: 'Return',
  drop: 'Drop shot',
  unknown: 'Unclassified',
}
export const outcomes: Record<string, string> = {
  winner: 'Winner',
  unforced: 'Unforced error',
  forced: 'Forced error',
  live: 'In play',
}

function pressureLabel(p: TimelinePoint) {
  if (p.matchPoint?.a || p.matchPoint?.b) return 'Match point'
  if (p.setPoint?.a || p.setPoint?.b) return 'Set point'
  if (p.star) return 'Star point'
  if (p.breakPoint) return p.breakConverted ? 'Break converted' : 'Break point saved'
}

// The saved report's contact log reconciles a final tap with the scorer's
// classification. Never transfer its result to a previous, timed shot.
export function catalog(timeline: TimelinePoint[], source: Rally[], duration: number) {
  const active = source.filter((r) => r.point && !r.undone)
  const byId = new Map(active.map((r) => [r.id, r]))
  const points = new Map(timeline.map((p) => [p.id, p]))
  return contactLog(timeline, active).log.flatMap(({ id, contacts }) => {
    const r = byId.get(id),
      point = points.get(id)!
    const start = r?.start?.time,
      end = r?.end?.time
    if (start == null || end == null || !(start >= 0 && end > start && end <= duration)) return []
    const items = contacts.flatMap((c, i) => {
      const time = c.t
      if (time == null || !(time >= start && time <= end)) return []
      const last = i === contacts.length - 1
      const shot: string = c.shot ?? 'unknown'
      return [
        {
          index: i,
          time,
          slot: c.player,
          ...(c.confidence && { confidence: c.confidence }),
          shot,
          side: c.side ?? '',
          style: c.smashType ?? c.returnType ?? (last ? r?.point?.smashType : undefined) ?? '',
          outcome: last ? point.outcome : 'live',
          previous: contacts[i - 1]?.shot ?? '',
        },
      ]
    })
    const pressure = pressureLabel(point)
    const stakes = stakesFor(point)
    const score = stakes && pressureScore(point)
    return items.length
      ? [
          {
            id,
            start,
            end,
            number: point.number,
            set: point.before.sets.length,
            items,
            stakes: score ? stakes : undefined,
            score,
            ...(pressure && { pressure }),
            ...(point.smashRecovery && { recovery: true }),
          },
        ]
      : []
  })
}
export type Point = ReturnType<typeof catalog>[number]
export function flatten(points: Point[], players: Entry['players']) {
  return points.flatMap((point) =>
    point.items.map((item) => {
      const name = players[item.slot].name
      const key = point.id + '-' + item.index
      const terms = normalize(
        [
          name,
          labels[item.shot] ?? item.shot,
          item.style,
          item.side,
          outcomes[item.outcome],
          'p' + point.number,
          'set' + point.set,
          item.previous ? 'after' + item.previous : '',
        ].join(' '),
      ).split(' ')
      return { ...item, point, name, key, terms }
    }),
  )
}
export type Clip = ReturnType<typeof flatten>[number]
function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
export function searchTerms(value: string) {
  return normalize(value)
    .replace(/\b(set|p|point) +(\d+)\b/g, (_, type, n) => (type === 'set' ? 'set' : 'p') + n)
    .replace(/\b(winner|error|lob|volley|return|serve)s\b/g, '$1')
    .replace(/\bsmashes\b/g, 'smash')
    .replace(/\bue\b/g, 'unforced')
    .replace(/\bafter (?:a |an |the )?(\w+)/g, 'after$1')
    .split(' ')
    .filter(Boolean)
}
export function matchesTerms(c: Clip, terms: string[]) {
  return terms.every((t) =>
    c.terms.some((word) => word === t || (!/^(?:p|set)\d+$/.test(t) && word.startsWith(t))),
  )
}
export function range(c: Clip, mode: string) {
  const { start, end } = c.point
  if (mode === 'Full rally') return [start, end]
  return [Math.max(start, c.time - (mode === 'Build-up' ? 7 : 2.5)), Math.min(end, c.time + 2.5)]
}

export const emptyFilters = { player: '', shot: '', side: '', set: '', outcome: '', query: '' }
export type ShotCriteria = typeof emptyFilters
export function filterShots(clips: Clip[], players: Entry['players'], filters: ShotCriteria) {
  const terms = searchTerms(filters.query)
  return clips.filter(
    (c) =>
      (!filters.player || players[c.slot].id === filters.player) &&
      (!filters.set || String(c.point.set) === filters.set) &&
      (!filters.side || c.side === filters.side) &&
      (!filters.shot || c.shot === filters.shot) &&
      (!filters.outcome || c.outcome === filters.outcome) &&
      matchesTerms(c, terms),
  )
}
