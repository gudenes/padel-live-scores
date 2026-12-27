'use server'
import { scoutingSession } from '@/lib/scouting/request-session'
import { canViewReports } from '@/lib/scouting-permissions'
import { pgPool } from '@/lib/db'
import { searchOptions } from './match-options'

export async function findMatchOptions(kind: 'player' | 'tournament', term: string) {
  if (!canViewReports((await scoutingSession())?.user)) throw Error('Access required')
  if (typeof term !== 'string' || (kind !== 'player' && kind !== 'tournament')) return []
  return searchOptions(pgPool(), kind, term)
}
