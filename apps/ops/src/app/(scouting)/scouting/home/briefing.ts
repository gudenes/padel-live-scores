import type { ProjectStatus } from '@/lib/scouting/projects/data'
import type { Person } from '@/lib/scouting/intelligence/model'

type Membership = { name: string; states: Map<string, ProjectStatus> }
export type CoveredPlayer = Person & { completed: number; total: number }
export type Snapshot = { completed: number; total: number; projects: number; people: CoveredPlayer[] | null }

export function summarize(groups: Membership[]) {
  // A pair and a tournament project can contain the same match.
  const matches = new Map(groups.flatMap((g) => [...g.states]))
  const completedIds = [...matches].filter(([, status]) => status === 'completed').map(([id]) => id)
  return { ids: [...matches.keys()], completedIds, projects: groups.length }
}
