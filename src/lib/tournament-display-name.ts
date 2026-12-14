import { isLeagueLevel } from './league-levels'

export function tournamentDisplayName(name: string, level?: string | null): string {
  if (!isLeagueLevel(level) || /\bPPL\b|pro padel league/i.test(name)) return name
  return `${level?.toLowerCase() === 'ppl_ii' ? 'PPL II' : 'PPL'} ${name}`
}
