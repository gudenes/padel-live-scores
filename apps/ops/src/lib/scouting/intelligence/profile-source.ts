import 'server-only'
import { publishedMovement } from './profile-tracking'
import { publishedContacts, type Located } from './profile-locations'
import { profileRallies, type WithRallies } from './profile-rallies'
import { summarizeProfile, type Sample } from './profile-analysis'
import type { Match } from './model'

export function nativeSample(m: Match, player: string, locations: Located[]): Sample {
  const rallies = (m.tactics as WithRallies | undefined)?.[profileRallies] ?? []
  const mapped = new Map<string, Located | null>()
  for (const l of locations) {
    if (l.match !== m.id || l.manual !== m.manual || l.touch == null) continue
    const key = l.point + '/' + l.touch
    mapped.set(key, mapped.has(key) ? null : l)
  }
  return {
    id: (m.manual ? 'manual:' : 'canonical:') + m.id,
    slot: m.players.findIndex((p) => p.id === player),
    stage: [m.tournament, m.round].filter(Boolean).join(' · '),
    rallies: rallies.map((p) => ({
      ...p,
      hits: p.hits.map((h) => {
        const l = mapped.get(p.id + '/' + h.touch)
        // Published y is measured from the back glass, not the net.
        if (!l || l.player !== m.players[h.slot]?.id || l.shot !== h.shot) return h
        return { ...h, xy: [l.x, 10 - l.y] as [number, number] }
      }),
    })),
  }
}

// Only the saved match detail can contribute rallies. Optional publications
// enrich those exact records with locations or movement, never extra matches.
export async function profileAnalysis(player: string, matches: Match[]) {
  const eligible = matches.filter((m) => !m.manual && m.winner && m.players.some((p) => p.id === player))
  let partial = false
  const [locations, tracking] = await Promise.all([
    publishedContacts(eligible, player).catch(() => {
      partial = true
      return []
    }),
    publishedMovement(eligible, player).catch(() => ({ values: new Map(), partial: true })),
  ])
  const samples: Sample[] = []
  for (const m of eligible) {
    const sample = nativeSample(m, player, locations)
    if (!sample.rallies.length) continue
    sample.movement = tracking.values.get(m.id)
    sample.partial = m.partial
    samples.push(sample)
  }
  return { ...summarizeProfile(samples), partial: partial || tracking.partial, source: 'Match details' }
}
