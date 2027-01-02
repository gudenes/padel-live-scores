import { matchDurationMinutes } from '@/lib/scouting/match-duration'
import type { ProjectStatus } from '@/lib/scouting/projects/data'
import type { ProjectDefinition, ProjectRule } from '@/lib/scouting/projects/rules'

type Row = { id: string; scheduled_at: string | null; duration: string | null }
type Detail = { minutes: number; timed: number; first?: string; last?: string }
export type ProjectDetails = Partial<Record<ProjectStatus | 'all', Detail>>
const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Madrid',
})

export function projectDetails(rows: Row[], states: Map<string, ProjectStatus>): ProjectDetails {
  const groups: ProjectDetails = {}
  // Membership rows are newest first. The same match only contributes to its stage and the project.
  for (const row of rows) {
    const stage = states.get(row.id)
    if (!stage) continue
    const minutes = matchDurationMinutes(row.duration)
    const when = row.scheduled_at ? new Date(row.scheduled_at) : null
    const day = when && Number.isFinite(+when) ? date.format(when) : null
    for (const key of ['all', stage] as const) {
      const result: Detail = (groups[key] ??= { minutes: 0, timed: 0 })
      if (minutes != null) {
        result.minutes += minutes
        result.timed++
      }
      if (day) {
        result.last ??= day
        result.first = day
      }
    }
  }
  return groups
}
export function projectDescription(project: ProjectDefinition, label: (rule: ProjectRule) => string) {
  if (project.match === 'all' && project.rules.length === 2) {
    const pair = project.rules.find((r) => r.field === 'pair')
    const from = project.rules.find((r) => r.field === 'from')
    if (pair && 'players' in pair && from && 'value' in from)
      return (
        'Tracks every match ' +
        pair.players.map((p) => p.name).join(' and ') +
        ' play together from ' +
        date.format(new Date(from.value + 'T12:00:00Z')) +
        ' onward.'
      )
  }
  const describe = (r: ProjectRule) => {
    if ('players' in r)
      return r.field === 'pair'
        ? r.players.map((p) => p.name).join(' and ') + ' play together'
        : r.players[0].name + ' plays'
    if (r.field === 'from' || r.field === 'to')
      return (
        'the match is played on or ' +
        (r.field === 'from' ? 'after ' : 'before ') +
        date.format(new Date(r.value + 'T12:00:00Z'))
      )
    if (r.field === 'tier') return 'the tournament tier is ' + label(r)
    return 'the round is ' + label(r)
  }
  return (
    'Tracks matches where ' +
    new Intl.ListFormat('en', { type: project.match === 'all' ? 'conjunction' : 'disjunction' }).format(
      project.rules.map(describe),
    ) +
    '.'
  )
}
