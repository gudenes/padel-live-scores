import type { Entry } from './catalog'
import type { Language } from './reel-tactics'

const rounds: Record<string, [string, string]> = {
  final: ['Final', 'Final'],
  finals: ['Final', 'Final'],
  semifinal: ['Semifinal', 'Semifinal'],
  semifinals: ['Semifinals', 'Semifinales'],
  quarterfinal: ['Quarterfinal', 'Cuartos de final'],
  quarterfinals: ['Quarterfinals', 'Cuartos de final'],
  final3rdplace: ['Third place', 'Tercer puesto'],
  thirdplace: ['Third place', 'Tercer puesto'],
  roundof16: ['Round of 16', 'Octavos de final'],
  roundof32: ['Round of 32', 'Dieciseisavos'],
  roundof64: ['Round of 64', 'Ronda de 64'],
}

export function matchInfo(entry: Pick<Entry, 'tournament' | 'round' | 'detail' | 'location'>, lang: Language) {
  const stage = entry.round ?? entry.detail.split(' · ')[0] ?? ''
  const key = stage.toLowerCase().replace(/[^a-z0-9]/g, '')
  const round = rounds[key]?.[lang === 'es' ? 1 : 0] ?? stage
  const [event, year] = entry.tournament.split(' · ')
  const title = event === 'Other matches' ? '' : event
  const city = entry.location?.trim()
  const finals = city && /^premier padel finals$/i.test(title)
  const place = city && !finals && !title.toLowerCase().includes(city.toLowerCase()) ? city : ''
  return {
    title: finals ? city + ' Premier Finals' : title || city || '',
    subtitle: [title && place, round, year].filter(Boolean).join('  ·  '),
  }
}

export type MatchInfo = ReturnType<typeof matchInfo>
